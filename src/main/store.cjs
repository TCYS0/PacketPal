'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// 数据目录：PacketPal。旧版（API Test Studio）目录若存在则自动迁移 data.json
const LEGACY_DATA_DIR = path.join(os.homedir(), '.api-test-studio');
// 数据目录可用环境变量覆盖（新名 PACKETPAL_DATA_DIR，兼容旧的 APITEST_DATA_DIR）
const DATA_DIR_ENV = process.env.PACKETPAL_DATA_DIR || process.env.APITEST_DATA_DIR;
const DATA_DIR = DATA_DIR_ENV || path.join(os.homedir(), '.packetpal');
const DATA_FILE = path.join(DATA_DIR, 'data.json');

// 某些受限运行环境（带文件系统代理的沙箱）会拒绝 rename / copyFile 这类
// 涉及两个路径的操作。为不破坏写入功能，统一提供单路径读写的等价降级。
let fallbackWarned = false;
function noteFallback(operation, reason) {
  if (fallbackWarned) return;
  fallbackWarned = true;
  process.stderr.write(`[store] ${operation} blocked by file policy (${reason}); using compatible fallback\n`);
}

function copyFileCompat(src, dest) {
  try {
    fs.copyFileSync(src, dest);
  } catch (error) {
    fs.writeFileSync(dest, fs.readFileSync(src));
    noteFallback('copyFileSync', error.message);
  }
}

function migrateLegacyData() {
  if (DATA_DIR_ENV) return;
  try {
    const legacyFile = path.join(LEGACY_DATA_DIR, 'data.json');
    if (fs.existsSync(DATA_FILE) || !fs.existsSync(legacyFile)) return;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    copyFileCompat(legacyFile, DATA_FILE);
    process.stderr.write(`[store] migrated data from ${LEGACY_DATA_DIR} to ${DATA_DIR}\n`);
  } catch (error) {
    process.stderr.write(`[store] migrate legacy data failed: ${error.message}\n`);
  }
}
migrateLegacyData();

// 历史记录保留时长可配置（settings.historyTtlHours，0 表示永久保留）
const DEFAULT_HISTORY_TTL_HOURS = 24;
// 每个请求保留的响应历史条数（0 表示不保存，只保留当前会话的实时响应）
const DEFAULT_RESPONSE_HISTORY_LIMIT = 5;
// 同时打开的标签页上限（0 表示不限制）
const DEFAULT_MAX_OPEN_TABS = 10;
const HISTORY_MAX = 500;

function historyTtlHours(data) {
  const value = data && data.settings ? Number(data.settings.historyTtlHours) : NaN;
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_HISTORY_TTL_HOURS;
}

function pruneHistory(data) {
  if (!data || !Array.isArray(data.history)) return data;
  const hours = historyTtlHours(data);
  const cutoff = hours > 0 ? Date.now() - hours * 60 * 60 * 1000 : -Infinity;
  data.history = data.history
    .filter((item) => {
      const time = Date.parse(item && item.createdAt ? item.createdAt : '');
      return Number.isFinite(time) ? time >= cutoff : false;
    })
    .slice(0, HISTORY_MAX);
  return data;
}

const defaultData = () => ({
  collections: [],
  history: [],
  environments: [],
  // 公共配置变量：独立于环境，任何环境下都会叠加生效
  configVariables: [],
  settings: {
    // MCP 服务默认随软件启动/退出；关闭自动启动后仍可在面板手动开启
    mcpAutoStart: true,
    mcpHttpEnabled: true,
    mcpPort: 3333,
    timeoutMs: 30000,
    screenshotDir: '', // 截图默认保存目录；为空时使用数据目录下的 screenshots/
    theme: 'system', // 界面主题：system 跟随系统 / light / dark
    language: 'zh-CN', // 界面语言：zh-CN 简体中文 / en English
    historyTtlHours: DEFAULT_HISTORY_TTL_HOURS, // 历史记录保留小时数，0 = 永久
    responseHistoryLimit: DEFAULT_RESPONSE_HISTORY_LIMIT, // 每个请求保留的响应历史条数，0 = 不保存
    maxOpenTabs: DEFAULT_MAX_OPEN_TABS, // 同时打开的标签页上限，0 = 不限制
    warnOnUnsavedClose: true, // 关闭有未保存修改的标签页前提醒
    autoSave: true, // 已保存请求修改后自动保存
  },
});

// ---- 跨进程文件锁 + 原子写 ----
// 桌面端与独立 stdio MCP 进程共享同一个 data.json，read-modify-write 必须串行化，
// 否则后写者会用旧快照覆盖先写者的修改；写入也必须原子，避免读到截断的半截 JSON。
const LOCK_FILE = path.join(DATA_DIR, '.data.json.lock');
const LOCK_STALE_MS = 10000; // 崩溃残留的锁在 10 秒后视为过期
const LOCK_RETRY_MS = 8;
const LOCK_TIMEOUT_MS = 3000;

function sleepSync(ms) {
  // 同步忙等：Node 提供 Atomics.wait，不依赖第三方锁库
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function withLock(fn) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const deadline = Date.now() + LOCK_TIMEOUT_MS;
  for (;;) {
    try {
      // 独占创建锁文件；已存在说明另一个进程正持有锁
      const fd = fs.openSync(LOCK_FILE, 'wx');
      fs.writeSync(fd, String(process.pid));
      fs.closeSync(fd);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try {
        const stat = fs.statSync(LOCK_FILE);
        if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) fs.unlinkSync(LOCK_FILE);
      } catch {
        /* 锁文件刚好被释放，下一轮重试 */
      }
      if (Date.now() >= deadline) {
        // 超时后放弃写入而不是强行覆盖，避免数据丢失；读操作不受影响
        throw new Error('数据文件正被其他进程占用，请稍后重试');
      }
      sleepSync(LOCK_RETRY_MS);
    }
  }
  try {
    return fn();
  } finally {
    try {
      fs.unlinkSync(LOCK_FILE);
    } catch {
      /* 锁文件可能已被 stale 清理 */
    }
  }
}

// 数据损坏时保留现场到 .broken 备份，并记住损坏状态：界面可以继续显示（返回空数据），
// 但 mutate 会拒绝写回，绝不用空数据覆盖原始文件造成永久丢失。
let corrupted = false;
function quarantineBrokenFile(message) {
  corrupted = true;
  try {
    copyFileCompat(DATA_FILE, `${DATA_FILE}.broken.${Date.now()}`);
  } catch {
    /* 备份失败也要拒绝继续写，避免覆盖损坏现场 */
  }
  process.stderr.write(`[store] data file is corrupted (${message}); writes blocked, backup kept\n`);
}

function read() {
  try {
    if (!fs.existsSync(DATA_FILE)) return defaultData();
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const data = { ...defaultData(), ...parsed, settings: { ...defaultData().settings, ...(parsed.settings || {}) } };
    // 读取时也按 24 小时过滤，避免界面/MCP 看到过期记录（不写盘）
    return pruneHistory(data);
  } catch (error) {
    // 文件存在但解析失败：这是"半截文件/磁盘损坏"。保留备份并标记损坏，
    // 返回空数据让界面可用；mutate 会据此拒绝覆盖，保护原始文件。
    if (!fs.existsSync(DATA_FILE)) return defaultData();
    quarantineBrokenFile(error.message);
    return defaultData();
  }
}

// 原子写：写临时文件 -> rename 覆盖。同目录 rename 是原子操作，
// 任何时刻其他进程读到的都是完整的旧文件或完整的新文件，不会是截断内容。
// 若运行环境禁止 rename（双路径操作），退化为单路径直接写：此时 tmp 里
// 已是完整内容，写入结果等价，只是失去原子性——优先保证功能不被卡死。
function write(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const payload = JSON.stringify(data, null, 2);
  const tmp = path.join(DATA_DIR, `.data.json.tmp.${process.pid}.${Date.now()}`);
  try {
    fs.writeFileSync(tmp, payload, 'utf8');
    try {
      fs.renameSync(tmp, DATA_FILE);
    } catch (renameError) {
      fs.writeFileSync(DATA_FILE, payload, 'utf8');
      noteFallback('renameSync', renameError.message);
    }
  } finally {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* rename 成功时 tmp 已不存在；忽略 */
    }
  }
}

function mutate(fn) {
  // 数据文件损坏时拒绝任何写入，避免用空数据覆盖损坏现场导致永久丢失
  if (corrupted) throw new Error('数据文件已损坏，已保留备份，写入被阻止');
  // read-modify-write 全程持跨进程锁，避免两个进程互相覆盖
  return withLock(() => {
    const data = read();
    const before = JSON.stringify(data);
    const result = fn(data);
    pruneHistory(data);
    // 无实际变更则不写盘（如移动到同一个集合、删除不存在的 id）
    if (JSON.stringify(data) !== before) write(data);
    return result;
  });
}

// 启动时清理磁盘上的过期历史（无其他变更时也不会反复写盘）
function sweepHistory() {
  const data = read();
  const before = (() => {
    try {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')).history?.length ?? 0;
    } catch {
      return 0;
    }
  })();
  if (data.history.length === before) return false;
  write(data);
  return true;
}

module.exports = {
  DATA_DIR,
  DATA_FILE,
  DEFAULT_HISTORY_TTL_HOURS,
  DEFAULT_RESPONSE_HISTORY_LIMIT,
  DEFAULT_MAX_OPEN_TABS,
  read,
  write,
  mutate,
  pruneHistory,
  sweepHistory,
  defaultData,
};
