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

function migrateLegacyData() {
  if (DATA_DIR_ENV) return;
  try {
    const legacyFile = path.join(LEGACY_DATA_DIR, 'data.json');
    if (fs.existsSync(DATA_FILE) || !fs.existsSync(legacyFile)) return;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.copyFileSync(legacyFile, DATA_FILE);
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

function read() {
  try {
    if (!fs.existsSync(DATA_FILE)) return defaultData();
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const data = { ...defaultData(), ...parsed, settings: { ...defaultData().settings, ...(parsed.settings || {}) } };
    // 读取时也按 24 小时过滤，避免界面/MCP 看到过期记录（不写盘）
    return pruneHistory(data);
  } catch (error) {
    process.stderr.write(`[store] failed to read data: ${error.message}\n`);
    return defaultData();
  }
}

function write(data) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function mutate(fn) {
  const data = read();
  const result = fn(data);
  pruneHistory(data);
  write(data);
  return result;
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
