'use strict';

/**
 * 响应历史：按「请求标识」保存每次发送的响应结果，独立存于 <数据目录>/responses.json。
 * 单独一个文件，避免每次发送都重写 data.json（集合/环境/请求历史）。
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const store = require('./store.cjs');

const FILE = path.join(store.DATA_DIR, 'responses.json');
// 单个响应体最多保留的字符数，超出部分截断并标记 truncated（避免一个 PDF/大报文把文件撑爆）
const MAX_BODY_CHARS = 200000;
// 全部记录合计上限（字节），超出时按时间从旧到新丢弃
const MAX_TOTAL_BYTES = 40 * 1024 * 1024;
// 每条请求最多保留条数的兜底上限（设置里可选 0-50）
const MAX_PER_KEY = 50;
const DEFAULT_LIMIT = 5;

function limitPerKey() {
  let value = NaN;
  try {
    const settings = store.read().settings || {};
    value = Number(settings.responseHistoryLimit);
  } catch {
    value = NaN;
  }
  if (!Number.isFinite(value) || value < 0) return DEFAULT_LIMIT;
  return Math.min(MAX_PER_KEY, Math.floor(value));
}

function readFile() {
  try {
    if (!fs.existsSync(FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const records = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.records) ? parsed.records : [];
    return records.filter((item) => item && item.id && item.key && item.response);
  } catch (error) {
    process.stderr.write(`[responses] read failed: ${error.message}\n`);
    return [];
  }
}

function sortDesc(records) {
  return records.slice().sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
}

function dropOldestToFit(records) {
  const list = sortDesc(records);
  if (list.length < 2) return list;
  // 增量计算总字节数：此前每丢一条都对整个数组重新 stringify（O(n²)），
  // 接近 40MB 上限时会明显卡顿。改为从最旧的一条开始逐条减去其序列化开销。
  const sizeOf = (item) => Buffer.byteLength(JSON.stringify(item), 'utf8') + 1; // +1 为数组分隔符
  let total = 2 + list.reduce((sum, item) => sum + sizeOf(item), 0); // [] 括号
  let keep = list.length;
  for (let i = list.length - 1; i > 0 && total > MAX_TOTAL_BYTES; i--) {
    total -= sizeOf(list[i]);
    keep--;
  }
  return keep === list.length ? list : list.slice(0, keep);
}

function writeFile(records) {
  const list = dropOldestToFit(records);
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(list, null, 2), 'utf8');
  return list;
}

/** 某个请求的响应历史（新的在前） */
function list(key) {
  if (!key) return [];
  return sortDesc(readFile().filter((item) => item.key === key));
}

function trimBody(response) {
  if (!response) return response;
  const body = typeof response.body === 'string' ? response.body : '';
  if (body.length <= MAX_BODY_CHARS) return response;
  return {
    ...response,
    body: body.slice(0, MAX_BODY_CHARS),
    truncated: true,
  };
}

/**
 * 追加一条响应记录，返回该请求最新的历史列表。
 * 设置里保留条数为 0 时不落盘（只保留当前会话里的实时响应）。
 */
function add(entry) {
  const key = entry && entry.key ? String(entry.key) : '';
  if (!key) return [];
  const limit = limitPerKey();
  if (limit <= 0) return [];

  const record = {
    id: crypto.randomUUID(),
    key,
    requestName: entry.requestName || '',
    method: entry.method || 'GET',
    url: entry.url || '',
    createdAt: new Date().toISOString(),
    response: trimBody(entry.response),
  };

  const all = readFile();
  const others = all.filter((item) => item.key !== key);
  const sameKey = [record, ...sortDesc(all.filter((item) => item.key === key))].slice(0, limit);
  writeFile([...others, ...sameKey]);
  return sortDesc(sameKey);
}

/** 清空某个请求（不传 key 时清空全部）的响应历史 */
function clear(key) {
  const records = readFile();
  const next = key ? records.filter((item) => item.key !== key) : [];
  writeFile(next);
  return next.length;
}

/** 按当前设置重新裁剪每条请求的保留条数（改设置后调用） */
function trimAll() {
  const limit = limitPerKey();
  if (limit <= 0) {
    writeFile([]);
    return 0;
  }
  const grouped = new Map();
  for (const record of sortDesc(readFile())) {
    const list = grouped.get(record.key) || [];
    if (list.length < limit) list.push(record);
    grouped.set(record.key, list);
  }
  const kept = [...grouped.values()].flat();
  writeFile(kept);
  return kept.length;
}

module.exports = { FILE, MAX_BODY_CHARS, DEFAULT_LIMIT, MAX_PER_KEY, list, add, clear, trimAll, limitPerKey };
