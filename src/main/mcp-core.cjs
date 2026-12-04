'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const nodePath = require('node:path');
const { execFile } = require('node:child_process');
const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { ListToolsRequestSchema, CallToolRequestSchema } = require('@modelcontextprotocol/sdk/types.js');
const store = require('./store.cjs');
const { BUILTIN_VARIABLES } = require('./builtins.cjs');
// MCP 服务名与版本跟 package.json 保持一致，避免多处硬编码
const pkg = require('../../package.json');
const { sendRequest } = require('./http.cjs');

const TOOLS = [
  {
    name: 'http_request',
    description:
      '发送 HTTP 请求并返回响应（支持 ${var} 变量占位符，以及 ${$timestamp}、${$uuid}、${$randomInt(6)} 等内置变量）。请求会自动写入历史记录。',
    inputSchema: {
      type: 'object',
      properties: {
        method: {
          type: 'string',
          description: 'HTTP 方法，默认 GET',
          enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
        },
        url: { type: 'string', description: '请求 URL' },
        headers: { type: 'object', description: '请求头键值对', additionalProperties: { type: 'string' } },
        query: { type: 'object', description: 'Query 参数键值对', additionalProperties: { type: 'string' } },
        body: { type: 'string', description: '请求体内容' },
        bodyType: { type: 'string', description: '请求体类型', enum: ['none', 'json', 'text', 'form'] },
        environment: { type: 'string', description: '可选：环境变量集名称；全局变量始终生效，环境同名变量覆盖全局' },
        timeoutMs: { type: 'number', description: '超时毫秒数，默认 30000' },
      },
      required: ['url'],
    },
  },
  {
    name: 'list_collections',
    description: '列出所有请求集合及其中的请求，按树形结构返回（子集合在 children 中）。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'create_collection',
    description: '创建集合；传 parentId 或 parentName 可创建子集合。',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '集合名称' },
        parentId: { type: 'string', description: '可选：父集合 ID' },
        parentName: { type: 'string', description: '可选：父集合名称（parentId 优先）' },
      },
      required: ['name'],
    },
  },
  {
    name: 'save_request',
    description:
      '把一个请求保存到集合中；可用 collectionId 或 collectionName 指定任意层级集合，都不传则保存到第一个集合。',
    inputSchema: {
      type: 'object',
      properties: {
        collectionId: { type: 'string', description: '集合 ID' },
        collectionName: { type: 'string', description: '集合名称（collectionId 省略时按名称查找）' },
        name: { type: 'string', description: '请求名称' },
        method: { type: 'string', description: 'HTTP 方法' },
        url: { type: 'string', description: '请求 URL' },
        headers: { type: 'object', description: '请求头键值对', additionalProperties: { type: 'string' } },
        query: { type: 'object', description: 'Query 参数键值对', additionalProperties: { type: 'string' } },
        body: { type: 'string', description: '请求体内容' },
        bodyType: { type: 'string', description: '请求体类型', enum: ['none', 'json', 'text', 'form'] },
      },
      required: ['name', 'url'],
    },
  },
  {
    name: 'rename_collection',
    description: '重命名指定集合（支持任意层级）。',
    inputSchema: {
      type: 'object',
      properties: {
        collectionId: { type: 'string', description: '集合 ID' },
        name: { type: 'string', description: '新名称' },
      },
      required: ['collectionId', 'name'],
    },
  },
  {
    name: 'delete_collection',
    description: '删除集合及其所有子集合和请求。',
    inputSchema: {
      type: 'object',
      properties: { collectionId: { type: 'string', description: '集合 ID' } },
      required: ['collectionId'],
    },
  },
  {
    name: 'rename_request',
    description: '重命名集合中的请求。',
    inputSchema: {
      type: 'object',
      properties: {
        collectionId: { type: 'string', description: '集合 ID' },
        requestId: { type: 'string', description: '请求 ID' },
        name: { type: 'string', description: '新名称' },
      },
      required: ['collectionId', 'requestId', 'name'],
    },
  },
  {
    name: 'delete_request',
    description: '删除集合中的请求。',
    inputSchema: {
      type: 'object',
      properties: {
        collectionId: { type: 'string', description: '集合 ID' },
        requestId: { type: 'string', description: '请求 ID' },
      },
      required: ['collectionId', 'requestId'],
    },
  },
  {
    name: 'list_environments',
    description: '列出所有环境变量集及其变量。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_all_variables',
    description:
      '返回全局变量与指定环境合并后的变量（环境同名变量覆盖全局），同时附带内置变量清单。不传 environment 时只返回全局变量。',
    inputSchema: {
      type: 'object',
      properties: { environment: { type: 'string', description: '可选：环境名称；不传只返回全局变量' } },
    },
  },
  {
    name: 'set_environment_variable',
    description: '设置环境变量（环境不存在时自动创建）。',
    inputSchema: {
      type: 'object',
      properties: {
        environment: { type: 'string', description: '环境名称；传 全局 / global 写入全局变量' },
        key: { type: 'string', description: '变量名' },
        value: { type: 'string', description: '变量值' },
      },
      required: ['environment', 'key', 'value'],
    },
  },
  {
    name: 'get_history',
    description: '查看最近的 HTTP 请求历史。',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: '返回条数，默认 20' } },
    },
  },
  {
    name: 'screenshot',
    description:
      '截取 PacketPal 当前窗口或整个屏幕，保存到本地并返回文件路径；默认同时返回 PNG 图片内容。保存目录可在软件「MCP 服务 → 截图保存目录」中配置。',
    inputSchema: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description:
            '可选：保存路径，可为完整文件路径（.png）或目录；省略时保存到软件设置的截图目录（默认数据目录下 screenshots/）',
        },
        target: {
          type: 'string',
          description: '截取范围：window=应用窗口（默认），screen=整个屏幕',
          enum: ['window', 'screen'],
        },
        includeImage: { type: 'boolean', description: '是否同时返回图片内容，默认 true' },
      },
    },
  },
];

function toEntries(object) {
  return Object.entries(object || {}).map(([key, value]) => ({ key, value: String(value), enabled: true }));
}

// 把 MCP 传入的表单字符串解析成键值对数组：优先按 JSON 对象，其次按 urlencoded
function toFormEntries(body) {
  if (!body) return [];
  try {
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return Object.entries(parsed).map(([key, value]) => ({ key, value: String(value), enabled: true }));
    }
  } catch {
    /* 非 JSON，按 urlencoded 解析 */
  }
  return [...new URLSearchParams(body)].map(([key, value]) => ({ key, value, enabled: true }));
}

// 集合以扁平数组 + parentId 存储；这里生成嵌套视图供 MCP 返回
function collectionTree(collections) {
  const nodes = new Map(collections.map((collection) => [collection.id, { ...collection, children: [] }]));
  const roots = [];
  nodes.forEach((node) => {
    const parent = node.parentId ? nodes.get(node.parentId) : null;
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  });
  return roots;
}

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

function findCollectionByRef(collections, { id, name }) {
  if (id) {
    const found = collections.find((collection) => collection.id === id);
    if (!found) throw new Error(`集合不存在: ${id}`);
    return found;
  }
  if (name) {
    const found = collections.find((collection) => collection.name === name);
    if (!found) throw new Error(`集合不存在: ${name}`);
    return found;
  }
  return null;
}

// 全局变量集的别名（保留 config/配置 兼容旧调用）
const CONFIG_ALIASES = ['global', '全局', '全局变量', 'config', '配置', '公共配置', '公共变量'];

// 全局变量集（不依赖环境）
function configVariables() {
  const data = store.read();
  return Object.fromEntries(
    (data.configVariables || [])
      .filter((v) => v.enabled !== false && (v.key || '').trim())
      .map((v) => [v.key.trim(), v.value]),
  );
}

// 全局变量打底，环境同名变量覆盖
function variablesFor(name) {
  const data = store.read();
  const base = configVariables();
  if (!name) return base;
  const alias = String(name).trim();
  if (CONFIG_ALIASES.includes(alias.toLowerCase())) return base;
  const env = (data.environments || []).find((item) => item.name === name);
  if (!env) throw new Error(`环境不存在: ${name}`);
  return {
    ...base,
    ...Object.fromEntries(
      (env.variables || []).filter((v) => v.enabled !== false && v.key).map((v) => [v.key.trim(), v.value]),
    ),
  };
}

function textResult(value, isError = false) {
  return {
    content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
    isError,
  };
}

// 截图能力由 Electron 主进程注入；独立 stdio 进程使用系统截图回退。
let screenshotProvider = null;
function setScreenshotProvider(provider) {
  screenshotProvider = typeof provider === 'function' ? provider : null;
}

function resolveScreenshotPath(input) {
  const settings = store.read().settings || {};
  const configuredDir = typeof settings.screenshotDir === 'string' ? settings.screenshotDir.trim() : '';
  const defaultDir = configuredDir ? expandHome(configuredDir) : nodePath.join(store.DATA_DIR, 'screenshots');
  const filename = `packetpal-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  const raw = input && input.trim() ? input.trim() : nodePath.join(defaultDir, filename);
  // 传入路径若是已存在目录、以分隔符结尾、或没有扩展名，则在该目录下生成文件名
  let resolved = expandHome(raw);
  const isDir =
    (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) ||
    /[\\/]$/.test(raw) ||
    !nodePath.extname(resolved);
  if (isDir) resolved = nodePath.join(resolved, filename);

  // 安全边界：截图路径由 MCP 工具参数提供（HTTP 场景可被网页间接触发），
  // 拒绝写入系统敏感目录，且绝不覆盖已有文件，避免成为任意文件写入原语。
  const normalized = nodePath.resolve(resolved);
  const lower = normalized.toLowerCase();
  const blockedRoots = ['/etc', '/usr', '/bin', '/sbin', '/var', '/system', '/windows', '/proc', '/sys', '/dev'];
  const home = os.homedir().toLowerCase();
  const blockedHidden = ['.ssh', '.aws', '.gnupg', '.config'];
  if (
    blockedRoots.some((dir) => lower === dir || lower.startsWith(`${dir}/`)) ||
    blockedHidden.some((name) => lower.startsWith(`${home}/${name}/`) || lower.includes(`/${name}/`)) ||
    fs.existsSync(normalized)
  ) {
    throw new Error('截图路径不安全或目标文件已存在，请换一个路径');
  }
  return normalized;
}

function expandHome(value) {
  if (value === '~') return os.homedir();
  if (value.startsWith('~/')) return nodePath.resolve(nodePath.join(os.homedir(), value.slice(2)));
  return nodePath.resolve(value);
}

async function captureWithSystem() {
  if (process.platform !== 'darwin') {
    throw new Error('当前平台未实现系统截图，请通过 macOS 桌面应用调用');
  }
  const tmp = nodePath.join(os.tmpdir(), `packetpal-${crypto.randomUUID()}.png`);
  const scaled = nodePath.join(os.tmpdir(), `packetpal-${crypto.randomUUID()}-small.png`);
  try {
    await new Promise((resolve, reject) => {
      execFile('/usr/sbin/screencapture', ['-x', '-t', 'png', tmp], { maxBuffer: 64 * 1024 * 1024 }, (error) =>
        error ? reject(error) : resolve(),
      );
    });
    // 全屏截图可能超过 10MB，缩小后再返回，避免 stdio 消息过大
    try {
      await new Promise((resolve, reject) => {
        execFile('/usr/bin/sips', ['-Z', '1600', tmp, '--out', scaled], { maxBuffer: 64 * 1024 * 1024 }, (error) =>
          error ? reject(error) : resolve(),
        );
      });
      return fs.readFileSync(scaled);
    } catch {
      return fs.readFileSync(tmp);
    }
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* 临时文件可能已不存在 */
    }
    try {
      fs.unlinkSync(scaled);
    } catch {
      /* 临时文件可能已不存在 */
    }
  }
}

async function captureScreenshot(args) {
  const target = args.target === 'screen' ? 'screen' : 'window';
  let buffer;
  let source;
  let note = '';
  if (target === 'window' && screenshotProvider) {
    buffer = await screenshotProvider();
    source = 'window';
  } else {
    buffer = await captureWithSystem();
    source = 'screen';
    if (target === 'window') {
      note = '当前 MCP 进程无法访问应用窗口，已回退为整个屏幕截图；通过桌面应用启动的 HTTP MCP 可截取应用窗口。';
    }
  }
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
  const filename = resolveScreenshotPath(args.path);
  fs.mkdirSync(nodePath.dirname(filename), { recursive: true });
  fs.writeFileSync(filename, buffer);
  const content = [
    {
      type: 'text',
      text: JSON.stringify(
        { ok: true, path: filename, source, bytes: buffer.length, ...(note ? { note } : {}) },
        null,
        2,
      ),
    },
  ];
  if (args.includeImage !== false) {
    content.push({ type: 'image', data: buffer.toString('base64'), mimeType: 'image/png' });
  }
  return { content };
}

async function handleTool(name, args) {
  const data = store.read();
  switch (name) {
    case 'http_request': {
      if (!args.url) throw new Error('url 不能为空');
      const variables = variablesFor(args.environment);
      // 构造一次请求对象，发送与写入历史复用同一份，避免历史里丢失 headers/query/body
      const request = {
        method: args.method || 'GET',
        url: args.url,
        headers: toEntries(args.headers),
        query: toEntries(args.query),
        body: args.body
          ? {
              mode: args.bodyType || 'json',
              content: args.body,
              form: (args.bodyType || '') === 'form' ? toFormEntries(args.body) : [],
            }
          : { mode: 'none', content: '', form: [] },
      };
      const result = await sendRequest(request, {
        variables,
        timeoutMs: args.timeoutMs || data.settings.timeoutMs,
      });
      store.mutate((d) => {
        d.history.unshift({
          id: crypto.randomUUID(),
          name: `${request.method} ${request.url}`,
          request,
          response: { status: result.status, timeMs: result.timeMs, ok: result.ok, error: result.error },
          createdAt: new Date().toISOString(),
        });
      });
      return textResult(result);
    }
    case 'list_collections':
      return textResult(collectionTree(data.collections));
    case 'create_collection': {
      if (!args.name) throw new Error('name 不能为空');
      const parent = findCollectionByRef(data.collections, { id: args.parentId, name: args.parentName });
      const collection = {
        id: crypto.randomUUID(),
        name: args.name,
        parentId: parent ? parent.id : null,
        requests: [],
        createdAt: new Date().toISOString(),
      };
      store.mutate((d) => d.collections.push(collection));
      return textResult(collection);
    }
    case 'save_request': {
      if (!args.name || !args.url) throw new Error('name 和 url 不能为空');
      const collection =
        findCollectionByRef(data.collections, { id: args.collectionId, name: args.collectionName }) ||
        data.collections[0];
      if (!collection) throw new Error('集合不存在，请先创建集合');
      const request = {
        id: crypto.randomUUID(),
        name: args.name,
        method: args.method || 'GET',
        url: args.url,
        headers: toEntries(args.headers),
        query: toEntries(args.query),
        body: {
          mode: args.bodyType || 'none',
          content: args.body || '',
          form: (args.bodyType || '') === 'form' ? toFormEntries(args.body) : [],
        },
        updatedAt: new Date().toISOString(),
      };
      store.mutate((d) => {
        const target = d.collections.find((c) => c.id === collection.id);
        target.requests.push(request);
      });
      return textResult(request);
    }
    case 'rename_collection': {
      if (!args.collectionId || !args.name) throw new Error('collectionId 和 name 不能为空');
      store.mutate((d) => {
        const collection = d.collections.find((c) => c.id === args.collectionId);
        if (!collection) throw new Error(`集合不存在: ${args.collectionId}`);
        collection.name = args.name;
      });
      return textResult({ ok: true, collectionId: args.collectionId, name: args.name });
    }
    case 'delete_collection': {
      if (!args.collectionId) throw new Error('collectionId 不能为空');
      store.mutate((d) => {
        const ids = collectionAndDescendants(d.collections, args.collectionId);
        d.collections = d.collections.filter((c) => !ids.has(c.id));
      });
      return textResult({ ok: true, collectionId: args.collectionId });
    }
    case 'rename_request': {
      if (!args.collectionId || !args.requestId || !args.name)
        throw new Error('collectionId、requestId 和 name 不能为空');
      store.mutate((d) => {
        const collection = d.collections.find((c) => c.id === args.collectionId);
        const request = collection?.requests.find((r) => r.id === args.requestId);
        if (!request) throw new Error('请求不存在');
        request.name = args.name;
        request.updatedAt = new Date().toISOString();
      });
      return textResult({ ok: true, requestId: args.requestId, name: args.name });
    }
    case 'delete_request': {
      if (!args.collectionId || !args.requestId) throw new Error('collectionId 和 requestId 不能为空');
      store.mutate((d) => {
        const collection = d.collections.find((c) => c.id === args.collectionId);
        if (collection) collection.requests = collection.requests.filter((r) => r.id !== args.requestId);
      });
      return textResult({ ok: true, requestId: args.requestId });
    }
    case 'list_environments':
      return textResult(data.environments);
    case 'get_all_variables': {
      const variables = variablesFor(args.environment);
      return textResult({
        total: Object.keys(variables).length,
        environment: args.environment || null,
        variables,
        builtins: BUILTIN_VARIABLES.map((item) => ({
          token: '${' + item.name + (item.args ? `(${item.args})` : '') + '}',
          desc: item.desc,
        })),
      });
    }
    case 'set_environment_variable': {
      if (!args.environment || !args.key) throw new Error('environment 和 key 不能为空');
      const isConfig = CONFIG_ALIASES.includes(String(args.environment).trim().toLowerCase());
      store.mutate((d) => {
        let list;
        if (isConfig) {
          if (!Array.isArray(d.configVariables)) d.configVariables = [];
          list = d.configVariables;
        } else {
          let env = d.environments.find((item) => item.name === args.environment);
          if (!env) {
            env = { id: crypto.randomUUID(), name: args.environment, variables: [] };
            d.environments.push(env);
          }
          list = env.variables;
        }
        const variable = list.find((v) => v.key === args.key);
        if (variable) variable.value = String(args.value);
        else list.push({ key: args.key, value: String(args.value), enabled: true });
      });
      return textResult({
        ok: true,
        environment: isConfig ? '全局' : args.environment,
        key: args.key,
        value: args.value,
      });
    }
    case 'get_history':
      return textResult(data.history.slice(0, args.limit || 20));
    case 'screenshot':
      return await captureScreenshot(args);
    default:
      return textResult(`未知工具: ${name}`, true);
  }
}

function createMcpServer() {
  const server = new Server({ name: pkg.name, version: pkg.version }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    try {
      return await handleTool(name, args || {});
    } catch (error) {
      return textResult(`调用失败: ${error.message}`, true);
    }
  });
  return server;
}

module.exports = { createMcpServer, TOOLS, handleTool, setScreenshotProvider };
