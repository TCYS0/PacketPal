'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const { app, BrowserWindow, ipcMain, nativeTheme, shell, dialog } = require('electron');
const store = require('./store.cjs');
const responses = require('./responses.cjs');
const transfer = require('./transfer.cjs');
const { sendRequest, interpolate } = require('./http.cjs');
const mcpHttp = require('./mcp-http.cjs');
const mcpCore = require('./mcp-core.cjs');

let mainWindow = null;
let settingsWindow = null;

// 递归收集集合及其所有子孙集合 ID（集合数据为扁平数组，用 parentId 表示层级）
function collectionAndDescendants(collections, rootId) {
  const ids = new Set([rootId]);
  let found = true;
  while (found) {
    found = false;
    for (const collection of collections) {
      if (collection.parentId && ids.has(collection.parentId) && !ids.has(collection.id)) {
        ids.add(collection.id);
        found = true;
      }
    }
  }
  return ids;
}

// 校验集合层级：不能把集合挂到自身或自己的子孙下面
function assertMovable(collections, id, parentId) {
  if (!parentId) return;
  if (parentId === id) throw new Error('不能移动到自身');
  const target = collections.find((c) => c.id === parentId);
  if (!target) throw new Error('目标集合不存在');
  let cursor = target;
  const guard = new Set();
  while (cursor && !guard.has(cursor.id)) {
    if (cursor.id === id) throw new Error('不能移动到自己的子集合中');
    guard.add(cursor.id);
    cursor = cursor.parentId ? collections.find((c) => c.id === cursor.parentId) : null;
  }
}

// 让 MCP 的 screenshot 工具可以直接截取应用窗口内容（优先工作台窗口）
mcpCore.setScreenshotProvider(async () => {
  const target =
    mainWindow && !mainWindow.isDestroyed()
      ? mainWindow
      : BrowserWindow.getAllWindows().find((win) => !win.isDestroyed()) || null;
  if (!target) throw new Error('应用窗口尚未打开');
  const image = await target.webContents.capturePage();
  return image.toPNG();
});

// 窗口底色跟随主题设置，避免启动时白色闪一下
function themeIsDark(mode) {
  return mode === 'dark' || (mode === 'system' && nativeTheme.shouldUseDarkColors);
}
function windowThemeColor() {
  const mode = (store.read().settings || {}).theme || 'system';
  return themeIsDark(mode) ? '#15171c' : '#f7f7f8';
}

// 向所有窗口广播（工作台 + 设置窗口都可能在线）
function eachWindow(run) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) run(win);
  }
}

// 同一个渲染入口，用 ?view=settings 区分工作台与设置窗口
function loadRenderer(win, view) {
  const distFile = path.join(app.getAppPath(), 'dist/index.html');
  if (!process.env.VITE_DEV_SERVER_URL && fs.existsSync(distFile)) {
    win.loadFile(distFile, view === 'settings' ? { query: { view: 'settings' } } : undefined);
    return;
  }
  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://127.0.0.1:5173';
  if (view !== 'settings') {
    win.loadURL(devUrl);
    return;
  }
  try {
    const target = new URL(devUrl);
    target.searchParams.set('view', 'settings');
    win.loadURL(target.toString());
  } catch {
    win.loadURL(devUrl);
  }
}

function denyExternalWindows(win) {
  if (!shell.setWindowOpenHandler) return;
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

const webPreferences = () => ({
  preload: path.join(__dirname, 'preload.cjs'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: false,
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    titleBarStyle: 'hiddenInset',
    backgroundColor: windowThemeColor(),
    webPreferences: webPreferences(),
  });

  loadRenderer(win, 'workbench');
  denyExternalWindows(win);
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  return win;
}

// 设置独立成窗口：工作台保持不动，可以边看设置边操作请求
function createSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    if (settingsWindow.isMinimized()) settingsWindow.restore();
    settingsWindow.show();
    settingsWindow.focus();
    return settingsWindow;
  }
  const win = new BrowserWindow({
    width: 1000,
    height: 720,
    minWidth: 780,
    minHeight: 540,
    titleBarStyle: 'hiddenInset',
    title: 'PacketPal 设置',
    backgroundColor: windowThemeColor(),
    webPreferences: webPreferences(),
  });
  settingsWindow = win;
  loadRenderer(win, 'settings');
  denyExternalWindows(win);
  win.on('closed', () => {
    if (settingsWindow === win) settingsWindow = null;
  });
  return win;
}

function broadcastMcpStatus() {
  const current = mcpHttp.status();
  eachWindow((win) => win.webContents.send('mcp:status', current));
  return current;
}

// 数据文件可能被应用内操作或独立 MCP 进程（stdio）修改，监听文件变化实时同步界面
let lastStoreSignature = '';
const storeSignature = (stats) => `${stats.mtimeMs}-${stats.size}`;
function broadcastStoreChange() {
  if (BrowserWindow.getAllWindows().length === 0) return;
  try {
    const data = store.read();
    eachWindow((win) => win.webContents.send('store:changed', data));
  } catch (error) {
    process.stderr.write(`[store] broadcast failed: ${error.message}\n`);
  }
}
function watchStoreChanges() {
  try {
    lastStoreSignature = storeSignature(fs.statSync(store.DATA_FILE));
  } catch {
    lastStoreSignature = '';
  }
  fs.watchFile(store.DATA_FILE, { interval: 200 }, (current) => {
    const signature = storeSignature(current);
    if (signature === lastStoreSignature) return;
    lastStoreSignature = signature;
    broadcastStoreChange();
  });
}

// 默认端口被占用时向后顺延，避免「随应用自启」因为端口冲突直接失败
async function startMcp(port, { fallback = true } = {}) {
  const base = Number(port) || 3333;
  const candidates = fallback ? Array.from({ length: 10 }, (_item, index) => base + index) : [base];
  let lastError = null;
  for (const candidate of candidates) {
    try {
      const result = await mcpHttp.start(candidate);
      broadcastMcpStatus();
      return result;
    } catch (error) {
      lastError = error;
      if (error.code !== 'EADDRINUSE') break;
    }
  }
  broadcastMcpStatus();
  throw lastError || new Error('MCP 服务启动失败');
}

async function stopMcp() {
  const result = await mcpHttp.stop();
  broadcastMcpStatus();
  return result;
}

function registerIpc() {
  ipcMain.handle('store:get', () => store.read());
  ipcMain.handle('app:info', () => ({
    dataDir: store.DATA_DIR,
    dataFile: store.DATA_FILE,
    mcpScript: path.join(__dirname, 'mcp-stdio.cjs'),
    version: app.getVersion(),
  }));

  // 把地址里的 ${变量} 与 ${$内置变量} 全部替换成实际值，供「带值复制」使用。
  // 用独立缓存：同一次替换里 ${$uuid} 之类只生成一次，多处引用保持一致。
  ipcMain.handle('request:resolve-url', (_event, url, variables) => {
    try {
      return interpolate(String(url || ''), variables || {}, { cache: new Map() });
    } catch (error) {
      process.stderr.write(`[resolve-url] failed: ${error.message}\n`);
      return String(url || '');
    }
  });

  ipcMain.handle('request:send', async (_event, request, variables) => {
    const data = store.read();
    const result = await sendRequest(request, {
      variables: variables || {},
      timeoutMs: data.settings.timeoutMs || 30000,
    });
    const name = `${request.method || 'GET'} ${request.url}`;
    store.mutate((d) => {
      d.history.unshift({
        id: crypto.randomUUID(),
        name,
        request,
        response: { status: result.status, timeMs: result.timeMs, ok: result.ok, error: result.error },
        createdAt: new Date().toISOString(),
      });
      // 过期/超量的裁剪统一在 store.mutate 内完成（保留最近 24 小时）
    });
    return result;
  });

  // 响应历史：按请求标识（saved:<id> / draft:<method url>）分别保存最近 N 次响应
  ipcMain.handle('responses:list', (_event, key) => {
    try {
      return responses.list(key);
    } catch (error) {
      process.stderr.write(`[responses] list failed: ${error.message}\n`);
      return [];
    }
  });
  ipcMain.handle('responses:add', (_event, entry) => {
    try {
      return responses.add(entry);
    } catch (error) {
      process.stderr.write(`[responses] add failed: ${error.message}\n`);
      return [];
    }
  });
  ipcMain.handle('responses:clear', (_event, key) => {
    try {
      responses.clear(key);
    } catch (error) {
      process.stderr.write(`[responses] clear failed: ${error.message}\n`);
    }
  });

  ipcMain.handle('collection:create', (_event, name, parentId) => {
    let collection;
    store.mutate((d) => {
      if (parentId && !d.collections.some((c) => c.id === parentId)) throw new Error('父集合不存在');
      collection = {
        id: crypto.randomUUID(),
        name,
        parentId: parentId || null,
        requests: [],
        createdAt: new Date().toISOString(),
      };
      d.collections.push(collection);
    });
    return collection;
  });
  ipcMain.handle('collection:rename', (_event, id, name) => {
    store.mutate((d) => {
      const collection = d.collections.find((c) => c.id === id);
      if (!collection) throw new Error('集合不存在');
      collection.name = name;
    });
  });
  // 设置集合标记色；传 null 表示清除
  ipcMain.handle('collection:color', (_event, id, color) => {
    if (color !== null && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) {
      throw new Error('颜色格式无效');
    }
    store.mutate((d) => {
      const collection = d.collections.find((c) => c.id === id);
      if (!collection) throw new Error('集合不存在');
      if (color === null) delete collection.color;
      else collection.color = color.toLowerCase();
    });
  });
  ipcMain.handle('collection:delete', (_event, id) => {
    store.mutate((d) => {
      const ids = collectionAndDescendants(d.collections, id);
      d.collections = d.collections.filter((c) => !ids.has(c.id));
    });
  });
  ipcMain.handle('request:save', (_event, collectionId, request) => {
    let saved;
    store.mutate((d) => {
      const collection = d.collections.find((c) => c.id === collectionId);
      if (!collection) throw new Error('集合不存在');
      saved = { ...request, id: crypto.randomUUID(), updatedAt: new Date().toISOString() };
      collection.requests.push(saved);
    });
    return saved;
  });
  ipcMain.handle('request:update', (_event, collectionId, requestId, request) => {
    store.mutate((d) => {
      const collection = d.collections.find((c) => c.id === collectionId);
      if (!collection) throw new Error('集合不存在');
      const index = collection.requests.findIndex((r) => r.id === requestId);
      if (index < 0) throw new Error('请求不存在');
      collection.requests[index] = { ...request, id: requestId, updatedAt: new Date().toISOString() };
    });
  });
  ipcMain.handle('request:rename', (_event, collectionId, requestId, name) => {
    store.mutate((d) => {
      const collection = d.collections.find((c) => c.id === collectionId);
      const request = collection?.requests.find((r) => r.id === requestId);
      if (!request) throw new Error('请求不存在');
      request.name = name;
      request.updatedAt = new Date().toISOString();
    });
  });
  ipcMain.handle('request:delete', (_event, collectionId, requestId) => {
    store.mutate((d) => {
      const collection = d.collections.find((c) => c.id === collectionId);
      if (collection) collection.requests = collection.requests.filter((r) => r.id !== requestId);
    });
    // 请求删了，它的响应历史一并清掉，避免留下孤儿记录
    try {
      responses.clear(`saved:${requestId}`);
    } catch (error) {
      process.stderr.write(`[responses] clear for deleted request failed: ${error.message}\n`);
    }
  });
  // 把请求移动到另一个集合（拖拽）
  ipcMain.handle('request:move', (_event, fromCollectionId, requestId, toCollectionId) => {
    store.mutate((d) => {
      const from = d.collections.find((c) => c.id === fromCollectionId);
      const to = d.collections.find((c) => c.id === toCollectionId);
      if (!from || !to) throw new Error('集合不存在');
      if (fromCollectionId === toCollectionId) return;
      const index = from.requests.findIndex((r) => r.id === requestId);
      if (index < 0) throw new Error('请求不存在');
      const [request] = from.requests.splice(index, 1);
      to.requests.push(request);
    });
  });
  // 调整集合层级（拖拽到其他集合或空白处变根集合）
  ipcMain.handle('collection:move', (_event, id, parentId) => {
    store.mutate((d) => {
      const collection = d.collections.find((c) => c.id === id);
      if (!collection) throw new Error('集合不存在');
      assertMovable(d.collections, id, parentId);
      collection.parentId = parentId || null;
    });
  });

  // 拖拽排序：请求在目标集合内插入到 beforeRequestId 之前（null 表示末尾）
  ipcMain.handle('request:reorder', (_event, fromCollectionId, requestId, toCollectionId, beforeRequestId) => {
    store.mutate((d) => {
      const from = d.collections.find((c) => c.id === fromCollectionId);
      const to = d.collections.find((c) => c.id === toCollectionId);
      if (!from || !to) throw new Error('集合不存在');
      const index = from.requests.findIndex((r) => r.id === requestId);
      if (index < 0) throw new Error('请求不存在');
      const [request] = from.requests.splice(index, 1);
      let insertAt = to.requests.length;
      if (beforeRequestId && beforeRequestId !== requestId) {
        const targetIndex = to.requests.findIndex((r) => r.id === beforeRequestId);
        if (targetIndex >= 0) insertAt = targetIndex;
      }
      to.requests.splice(insertAt, 0, request);
    });
  });

  // 拖拽排序：集合改到 parentId 下，并插到 beforeCollectionId 之前（null 表示末尾）
  ipcMain.handle('collection:reorder', (_event, id, parentId, beforeCollectionId) => {
    store.mutate((d) => {
      const collection = d.collections.find((c) => c.id === id);
      if (!collection) throw new Error('集合不存在');
      assertMovable(d.collections, id, parentId);
      const index = d.collections.findIndex((c) => c.id === id);
      d.collections.splice(index, 1);
      collection.parentId = parentId || null;
      if (beforeCollectionId && beforeCollectionId !== id) {
        const targetIndex = d.collections.findIndex((c) => c.id === beforeCollectionId);
        if (targetIndex >= 0) {
          d.collections.splice(targetIndex, 0, collection);
          return;
        }
      }
      d.collections.push(collection);
    });
  });
  ipcMain.handle('history:clear', () => {
    store.mutate((d) => {
      d.history = [];
    });
  });

  ipcMain.handle('environment:create', (_event, name) => {
    const environment = { id: crypto.randomUUID(), name, variables: [{ key: '', value: '', enabled: true }] };
    store.mutate((d) => d.environments.push(environment));
    return environment;
  });
  ipcMain.handle('environment:delete', (_event, id) => {
    store.mutate((d) => {
      d.environments = d.environments.filter((e) => e.id !== id);
    });
  });
  ipcMain.handle('environment:update', (_event, environment) => {
    store.mutate((d) => {
      const index = d.environments.findIndex((e) => e.id === environment.id);
      if (index >= 0) d.environments[index] = environment;
    });
  });
  ipcMain.handle('config:update-variables', (_event, variables) => {
    store.mutate((d) => {
      d.configVariables = Array.isArray(variables) ? variables : [];
    });
  });
  ipcMain.handle('theme:apply', (_event, theme) => {
    const mode = ['system', 'light', 'dark'].includes(theme) ? theme : 'system';
    nativeTheme.themeSource = mode;
    eachWindow((win) => win.setBackgroundColor(themeIsDark(mode) ? '#15171c' : '#f7f7f8'));
  });
  ipcMain.handle('window:open-settings', () => {
    createSettingsWindow();
  });

  ipcMain.handle('settings:update', async (_event, settings) => {
    const previous = store.read().settings;
    store.mutate((d) => {
      d.settings = { ...d.settings, ...settings };
    });
    const next = store.read().settings;
    // 响应历史保留条数变了：立即按新设置裁剪已有记录
    if (Number(previous.responseHistoryLimit) !== Number(next.responseHistoryLimit)) {
      try {
        responses.trimAll();
      } catch (error) {
        process.stderr.write(`[settings] trim responses failed: ${error.message}\n`);
      }
    }
    const current = mcpHttp.status();
    if (next.mcpHttpEnabled && (!current.running || current.port !== next.mcpPort)) {
      await startMcp(next.mcpPort);
      // 端口被占用时会向后顺延，把实际端口回写设置，避免界面显示与实际不符、反复触发重启
      const started = mcpHttp.status();
      if (started.running && started.port !== next.mcpPort) {
        store.mutate((d) => {
          d.settings.mcpPort = started.port;
        });
        next.mcpPort = started.port;
        broadcastStoreChange();
      }
    } else if (!next.mcpHttpEnabled && current.running) {
      await stopMcp();
    }
    void previous;
    return next;
  });

  ipcMain.handle('mcp:tools', () => mcpHttp.TOOLS);
  ipcMain.handle('app:open-data-dir', () => shell.openPath(store.DATA_DIR));

  // 导出请求：只写文件，不改本地数据。collectionId 为空表示导出全部（含环境与公共变量）
  ipcMain.handle('transfer:export', async (event, options) => {
    const collectionId = typeof options?.collectionId === 'string' ? options.collectionId : '';
    const data = store.read();
    const payload = transfer.buildExport(data, { version: app.getVersion(), collectionId });
    if (payload.collections.length === 0) throw new Error('没有可导出的请求');
    const requests = payload.collections.reduce((sum, item) => sum + item.requests.length, 0);

    const target = collectionId ? data.collections.find((item) => item.id === collectionId) : null;
    const safeName = (target ? target.name : 'PacketPal-全部请求').replace(/[\\/:*?"<>|]/g, '-').slice(0, 60);
    const stamp = new Date().toISOString().slice(0, 10);
    const fileName = `${safeName}-${stamp}.json`;
    const win = BrowserWindow.fromWebContents(event.sender);
    const dialogOptions = {
      title: collectionId ? '导出该集合' : '导出全部请求',
      defaultPath: path.join(app.getPath('downloads'), fileName),
      filters: [{ name: 'PacketPal 请求文件', extensions: ['json'] }],
    };
    const result = win ? await dialog.showSaveDialog(win, dialogOptions) : await dialog.showSaveDialog(dialogOptions);
    if (result.canceled || !result.filePath) return { canceled: true };
    fs.writeFileSync(result.filePath, JSON.stringify(payload, null, 2), 'utf8');
    return {
      canceled: false,
      filePath: result.filePath,
      collections: payload.collections.length,
      requests,
      environments: (payload.environments || []).length,
    };
  });

  // 导入请求：合并进当前数据（集合/请求都重编 id，环境按名称合并，公共变量按 key 合并）
  ipcMain.handle('transfer:import', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const dialogOptions = {
      title: '导入请求文件',
      properties: ['openFile'],
      filters: [
        { name: '请求文件', extensions: ['json'] },
        { name: '全部文件', extensions: ['*'] },
      ],
    };
    const result = win ? await dialog.showOpenDialog(win, dialogOptions) : await dialog.showOpenDialog(dialogOptions);
    if (result.canceled || !result.filePaths?.length) return { canceled: true };
    const filePath = result.filePaths[0];
    const text = fs.readFileSync(filePath, 'utf8');
    const imported = transfer.parseImport(text);
    if (!imported.collections.length) throw new Error('文件里没有任何请求');
    const summary = store.mutate((data) => transfer.mergeInto(data, imported));
    broadcastStoreChange();
    return { canceled: false, fileName: path.basename(filePath), summary };
  });
  // 应用内目录浏览器（取代系统原生选择框）：只返回目录列表，不弹系统面板
  ipcMain.handle('app:list-dir', (_event, target) => {
    const home = os.homedir();
    const raw = typeof target === 'string' ? target.trim() : '';
    let resolved = raw ? path.resolve(raw.startsWith('~') ? path.join(home, raw.slice(1)) : raw) : home;
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) resolved = home;
    const parent = path.dirname(resolved);
    const shortcuts = [
      { label: '个人目录', path: home },
      { label: '桌面', path: path.join(home, 'Desktop') },
      { label: '下载', path: path.join(home, 'Downloads') },
      { label: '图片', path: path.join(home, 'Pictures') },
      { label: '数据目录', path: store.DATA_DIR },
    ].filter((item) => fs.existsSync(item.path));
    try {
      const dirs = fs
        .readdirSync(resolved, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
        .map((entry) => ({ name: entry.name, path: path.join(resolved, entry.name) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'));
      return { path: resolved, parent: parent === resolved ? null : parent, dirs, shortcuts };
    } catch (error) {
      return { path: resolved, parent: parent === resolved ? null : parent, dirs: [], shortcuts, error: error.message };
    }
  });
  ipcMain.handle('app:open-path', async (_event, target) => {
    if (!target) return '路径为空';
    // 该通道只用于打开截图目录。限制为绝对路径并拒绝系统敏感目录，
    // 避免渲染层被污染时借主进程能力在任意位置创建目录/启动系统程序。
    let resolved;
    try {
      resolved = path.resolve(target);
    } catch {
      return '无效路径';
    }
    const lower = resolved.toLowerCase();
    const blocked = ['/etc', '/usr', '/bin', '/sbin', '/var', '/system', '/windows', '/proc', '/sys', '/dev'];
    if (blocked.some((dir) => lower === dir || lower.startsWith(`${dir}/`))) return '不允许打开该路径';
    // 若目录不存在则先创建，方便直接打开尚未生成的截图目录
    try {
      fs.mkdirSync(resolved, { recursive: true });
    } catch {
      /* 交给系统打开 */
    }
    return shell.openPath(resolved);
  });
  ipcMain.handle('mcp:status', () => mcpHttp.status());
  ipcMain.handle('mcp:start', (_event, port) => startMcp(port));
  ipcMain.handle('mcp:stop', () => stopMcp());
}

app.whenReady().then(async () => {
  // 开发运行时也让 Dock 显示自定义图标；打包后由 app bundle 的 icon.icns 提供
  try {
    const devIcon = path.join(app.getAppPath(), 'build', 'icon.png');
    if (app.dock && fs.existsSync(devIcon)) app.dock.setIcon(devIcon);
  } catch {
    /* 忽略非 macOS 或图标缺失 */
  }
  registerIpc();
  mainWindow = createWindow();
  // 启动即清理超过 24 小时的历史记录
  try {
    store.sweepHistory();
  } catch (error) {
    process.stderr.write(`[store] sweep history failed: ${error.message}\n`);
  }
  watchStoreChanges();
  const settings = store.read().settings;
  // MCP 默认随应用启动（mcpAutoStart 默认为 true；老数据也会按默认值补齐）
  if (settings.mcpAutoStart) {
    try {
      const started = await startMcp(settings.mcpPort);
      // 实际端口可能因占用而顺延，同步给设置面板与下次启动
      if (started.port && started.port !== settings.mcpPort) {
        store.mutate((d) => {
          d.settings.mcpPort = started.port;
          d.settings.mcpHttpEnabled = true;
        });
        broadcastStoreChange();
      } else if (!settings.mcpHttpEnabled) {
        store.mutate((d) => {
          d.settings.mcpHttpEnabled = true;
        });
        broadcastStoreChange();
      }
    } catch (error) {
      process.stderr.write(`[mcp] auto start failed: ${error.message}\n`);
    }
  }
  app.on('activate', () => {
    // 只剩设置窗口时，点 Dock 图标重新拉起工作台
    if (!mainWindow || mainWindow.isDestroyed()) mainWindow = createWindow();
    else mainWindow.focus();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// 退出软件时关闭 MCP 服务（不拦截退出流程，避免进程挂住不退出）
let quitting = false;
app.on('before-quit', () => {
  if (quitting) return;
  quitting = true;
  fs.unwatchFile(store.DATA_FILE);
  if (!mcpHttp.status().running) return;
  process.stderr.write('[app] quitting, stopping MCP server\n');
  mcpHttp.stop().catch(() => {});
});
