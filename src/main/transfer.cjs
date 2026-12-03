'use strict';

const crypto = require('node:crypto');

// 导出文件格式标识：PacketPal 自己导出的文件带这个标记，导入时据此识别
const FORMAT = 'packetpal-transfer';
const VERSION = 1;

const newId = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function asString(value, fallback = '') {
  if (value === undefined || value === null) return fallback;
  return String(value);
}

// 键值对（header / query / path / cookie / 表单 / 变量）统一成应用内部结构
function normalizeKeyValues(list) {
  if (!Array.isArray(list)) return [];
  const result = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const key = asString(item.key ?? item.name ?? '');
    const value = asString(item.value);
    if (!key && !value) continue;
    const entry = { key, value, enabled: item.enabled !== false && item.disabled !== true };
    if (item.desc) entry.desc = asString(item.desc);
    result.push(entry);
  }
  return result;
}

const BODY_MODES = ['none', 'json', 'text', 'form', 'file'];

function normalizeBody(body) {
  const source = body && typeof body === 'object' ? body : {};
  const mode = BODY_MODES.includes(source.mode) ? source.mode : 'none';
  const result = {
    mode,
    content: asString(source.content ?? source.raw),
    form: normalizeKeyValues(source.form ?? source.urlencoded),
  };
  if (source.kind) result.kind = asString(source.kind);
  if (['JSON', 'Text', 'HTML', 'XML'].includes(source.rawFormat)) result.rawFormat = source.rawFormat;
  return result;
}

function normalizeRequest(source) {
  const request = source && typeof source === 'object' ? source : {};
  const result = {
    name: asString(request.name, '未命名请求'),
    method: asString(request.method, 'GET').toUpperCase(),
    url: asString(request.url),
    headers: normalizeKeyValues(request.headers),
    query: normalizeKeyValues(request.query),
    body: normalizeBody(request.body),
  };
  if (Array.isArray(request.path)) result.path = normalizeKeyValues(request.path);
  if (Array.isArray(request.cookies)) result.cookies = normalizeKeyValues(request.cookies);
  return result;
}

function normalizeCollection(source) {
  const collection = source && typeof source === 'object' ? source : {};
  return {
    // 保留原 id 只为导入时还原父子层级，合并时会重新分配
    id: asString(collection.id),
    name: asString(collection.name, '未命名集合'),
    parentId: collection.parentId === undefined || collection.parentId === null ? null : asString(collection.parentId),
    createdAt: asString(collection.createdAt, now()),
    requests: Array.isArray(collection.requests) ? collection.requests.map(normalizeRequest) : [],
  };
}

function normalizeEnvironment(source) {
  const env = source && typeof source === 'object' ? source : {};
  return { name: asString(env.name, '未命名环境'), variables: normalizeKeyValues(env.variables) };
}

/* ------------------------------- 导出 ------------------------------- */

// 取某个集合及其所有子孙集合（数据是扁平数组，用 parentId 表示层级）
function collectWithDescendants(collections, rootId) {
  const ids = new Set([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const item of collections) {
      if (!ids.has(item.id) && item.parentId && ids.has(item.parentId)) {
        ids.add(item.id);
        grew = true;
      }
    }
  }
  return collections.filter((item) => ids.has(item.id));
}

/**
 * 生成导出内容。
 * collectionId 为空表示导出全部集合；否则只导出该集合及其子集合。
 * 环境变量与公共变量只在「导出全部」时带上，单集合导出保持精简。
 */
function buildExport(data, { version = '', collectionId = '' } = {}) {
  const all = Array.isArray(data?.collections) ? data.collections : [];
  const picked = collectionId ? collectWithDescendants(all, collectionId) : all;
  const payload = {
    format: FORMAT,
    version: VERSION,
    app: `PacketPal ${version}`.trim(),
    exportedAt: now(),
    collections: picked.map(normalizeCollection),
  };
  if (!collectionId) {
    payload.environments = (Array.isArray(data?.environments) ? data.environments : []).map(normalizeEnvironment);
    payload.configVariables = normalizeKeyValues(data?.configVariables);
  }
  return payload;
}

/* ------------------------------- 导入 ------------------------------- */

// Postman 集合（v2.0 / v2.1）→ 内部结构，方便别人直接把手上的 Postman 文件丢进来
function fromPostman(text) {
  let root;
  try {
    root = JSON.parse(text);
  } catch {
    throw new Error('文件不是合法的 JSON');
  }
  const schema = asString(root?.info?.schema);
  const isPostman = /schema\.getpostman\.com/i.test(schema) || (Array.isArray(root?.item) && root?.info);
  if (!isPostman) return null;

  const collections = [];
  const rootName = asString(root?.info?.name, '导入的 Postman 集合');
  const rootCollection = { id: '__pm_root', name: rootName, parentId: null, createdAt: now(), requests: [] };
  collections.push(rootCollection);

  const walk = (items, parent) => {
    if (!Array.isArray(items)) return;
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      if (Array.isArray(item.item)) {
        const folder = {
          id: `__pm_${collections.length}`,
          name: asString(item.name, '未命名文件夹'),
          parentId: parent.id,
          createdAt: now(),
          requests: [],
        };
        collections.push(folder);
        walk(item.item, folder);
        continue;
      }
      if (item.request) {
        const raw = item.request;
        const url = typeof raw.url === 'string' ? raw.url : asString(raw.url?.raw ?? raw.url?.toString?.());
        const query = Array.isArray(raw.url?.query) ? raw.url.query : [];
        const headerList = Array.isArray(raw.header) ? raw.header : [];
        const body = raw.body && typeof raw.body === 'object' ? raw.body : null;
        const bodyMode = body?.mode;
        const request = {
          name: asString(item.name, '未命名请求'),
          method: asString(raw.method, 'GET').toUpperCase(),
          url,
          headers: normalizeKeyValues(headerList),
          query: normalizeKeyValues(query),
          body: {
            mode:
              bodyMode === 'raw'
                ? 'json'
                : bodyMode === 'urlencoded'
                  ? 'form'
                  : bodyMode === 'formdata'
                    ? 'form'
                    : 'none',
            content: asString(body?.raw),
            form: normalizeKeyValues(body?.urlencoded ?? body?.formdata),
            kind:
              bodyMode === 'formdata'
                ? 'form-data'
                : bodyMode === 'urlencoded'
                  ? 'urlencoded'
                  : bodyMode === 'raw'
                    ? 'raw'
                    : 'none',
            rawFormat: asString(body?.options?.raw?.language).toLowerCase() === 'json' ? 'JSON' : 'Text',
          },
        };
        parent.requests.push(request);
      }
    }
  };
  walk(root.item, rootCollection);

  return { collections, environments: [], configVariables: [] };
}

/**
 * 解析导入文件。支持 PacketPal 导出文件、直接拿 data.json、以及 Postman 集合。
 * 返回归一化后的 { collections, environments, configVariables }，其中集合仍带原 id（合并时再重编）。
 */
function parseImport(text) {
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('文件不是合法的 JSON');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('文件内容不是有效的请求数据');

  const postman = fromPostman(text);
  if (postman) return postman;

  if (parsed.format !== FORMAT && !Array.isArray(parsed.collections)) {
    throw new Error('不是 PacketPal 导出的文件（也未能识别为 Postman 集合）');
  }
  if (Array.isArray(parsed.collections) && parsed.collections.length === 0) {
    throw new Error('文件里没有任何集合');
  }

  // id 可能缺失或重复（手工改过的文件），补一个临时 id 保证父子关系不会串
  const seen = new Set();
  const collections = (parsed.collections || []).map((item, index) => {
    const normalized = normalizeCollection(item);
    if (!normalized.id || seen.has(normalized.id)) normalized.id = `__import_${index}`;
    seen.add(normalized.id);
    return normalized;
  });

  return {
    collections,
    environments: (Array.isArray(parsed.environments) ? parsed.environments : []).map(normalizeEnvironment),
    configVariables: normalizeKeyValues(parsed.configVariables),
  };
}

/**
 * 把导入内容合并进当前数据（原地修改）。
 * - 集合与请求一律重新分配 id，避免覆盖本地已有的同名/同 id 数据；
 * - 原 parentId 通过 id 映射改写，指向不存在的父集合时落到根级；
 * - 环境按名称合并（同名环境只补缺失变量），公共变量按 key 合并。
 */
function mergeInto(data, imported) {
  const summary = { collections: 0, requests: 0, environments: 0, mergedEnvironments: 0, variables: 0 };

  const idMap = new Map();
  for (const item of imported.collections) idMap.set(item.id, newId());

  for (const item of imported.collections) {
    const requests = item.requests.map((request) => {
      summary.requests += 1;
      return { ...request, id: newId(), updatedAt: item.createdAt || now() };
    });
    data.collections.push({
      id: idMap.get(item.id),
      name: item.name,
      parentId: item.parentId && idMap.has(item.parentId) ? idMap.get(item.parentId) : null,
      createdAt: item.createdAt || now(),
      requests,
    });
    summary.collections += 1;
  }

  const existingByName = new Map(
    (Array.isArray(data.environments) ? data.environments : []).map((env) => [env.name.trim(), env]),
  );
  for (const env of imported.environments) {
    const found = existingByName.get(env.name.trim());
    if (found) {
      summary.mergedEnvironments += 1;
      for (const variable of env.variables) {
        const hit = found.variables.find((item) => item.key === variable.key);
        if (hit) {
          if (!hit.value && variable.value) hit.value = variable.value;
        } else {
          found.variables.push(variable);
          summary.variables += 1;
        }
      }
      continue;
    }
    const created = { id: newId(), name: env.name, variables: env.variables };
    data.environments.push(created);
    existingByName.set(env.name.trim(), created);
    summary.environments += 1;
    summary.variables += env.variables.length;
  }

  if (!Array.isArray(data.configVariables)) data.configVariables = [];
  for (const variable of imported.configVariables) {
    const hit = data.configVariables.find((item) => item.key === variable.key);
    if (hit) {
      if (!hit.value && variable.value) hit.value = variable.value;
    } else {
      data.configVariables.push(variable);
      summary.variables += 1;
    }
  }

  return summary;
}

module.exports = { FORMAT, VERSION, buildExport, parseImport, mergeInto };
