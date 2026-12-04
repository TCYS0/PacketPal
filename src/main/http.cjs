'use strict';

const { resolveBuiltin } = require('./builtins.cjs');

// 响应体上限：防止服务器在超时前持续高速返回数据耗尽主进程内存。
// 历史保存的 MAX_BODY_CHARS 截断只作用于写盘，保护不了这里的内存峰值。
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024;

async function readBodyLimited(response, maxBytes) {
  const parts = [];
  let total = 0;
  if (!response.body) return { buffer: Buffer.alloc(0), text: '' };
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`响应体超过 ${Math.round(maxBytes / 1024 / 1024)}MB 上限，已中止读取`);
      }
      parts.push(Buffer.from(value));
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      /* 已取消时可能已释放 */
    }
  }
  const buffer = Buffer.concat(parts, total);
  return { buffer, text: buffer.toString('utf8') };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 变量占位符：${VAR} / ${$内置变量(参数)}；兼容旧写法 {{VAR}}
const VAR_RE = /\$\{\s*(\$[A-Za-z][A-Za-z0-9_]*(?:\([^)]*\))?|[A-Za-z0-9_.-]+)\s*\}|\{\{\s*([^{}]+?)\s*\}\}/g;

function interpolate(value, variables, ctx) {
  if (typeof value !== 'string') return value || '';
  if (!value.includes('${') && !value.includes('{{')) return value;
  return value.replace(VAR_RE, (match, dollarKey, braceKey) => {
    const name = String(dollarKey || braceKey || '').trim();
    // $ 开头先当内置变量解析（时间戳 / UUID / 随机数等），不是内置变量再回落给环境变量
    if (name.startsWith('$')) {
      const builtin = resolveBuiltin(name, ctx);
      if (builtin !== null) return builtin;
    }
    return Object.prototype.hasOwnProperty.call(variables, name) ? String(variables[name]) : match;
  });
}

function enabledEntries(entries, variables, ctx) {
  return (entries || [])
    .filter((item) => item && item.enabled !== false && item.key)
    .map((item) => [interpolate(item.key, variables, ctx), interpolate(item.value, variables, ctx)]);
}

function buildBody(body, variables, ctx) {
  if (!body || body.mode === 'none' || !body.content) return { payload: undefined, contentType: null };
  const content = interpolate(body.content, variables, ctx);
  switch (body.mode) {
    case 'json':
      return { payload: content, contentType: 'application/json' };
    case 'text':
      return { payload: content, contentType: 'text/plain' };
    case 'form': {
      const entries = enabledEntries(body.form || [], variables, ctx);
      const params = new URLSearchParams(entries);
      return { payload: params.toString(), contentType: 'application/x-www-form-urlencoded' };
    }
    case 'file':
      return { payload: content, contentType: 'application/octet-stream' };
    default:
      return { payload: content, contentType: null };
  }
}

async function sendRequest(request, options = {}) {
  const started = Date.now();
  // 入口校验：request 为空时直接返回结构化错误，避免异常逃逸出 try 造成 unhandled rejection
  if (!request || typeof request !== 'object') {
    return {
      ok: false,
      error: '请求参数无效',
      url: '',
      timeMs: 0,
      size: 0,
      headers: {},
      contentType: '',
      body: '',
    };
  }
  const variables = options.variables || {};
  // 同一次请求内共享缓存：同一个内置变量（如 ${$uuid}）多处引用取值一致
  const ctx = { cache: new Map() };
  let urlText = interpolate(request.url || '', variables, ctx);
  const headers = Object.fromEntries(enabledEntries(request.headers, variables, ctx));
  const query = enabledEntries(request.query, variables, ctx);
  const pathParams = enabledEntries(request.path, variables, ctx);
  const cookieParams = enabledEntries(request.cookies, variables, ctx);
  const method = (request.method || 'GET').toUpperCase();
  const timeout = options.timeoutMs || 30000;

  try {
    if (!urlText) throw new Error('URL 不能为空');
    // Path 参数：支持 :name 与 {name} 两种占位符
    for (const [key, value] of pathParams) {
      urlText = urlText.replace(new RegExp(`:${escapeRegExp(key)}(?=[/?#]|$)`, 'g'), encodeURIComponent(value));
      urlText = urlText.replace(new RegExp(`\\{${escapeRegExp(key)}\\}`, 'g'), encodeURIComponent(value));
    }
    // Cookie 参数：合并为 Cookie 请求头（不覆盖用户手动写的 Cookie）
    if (cookieParams.length) {
      const cookieHeader = cookieParams.map(([key, value]) => `${key}=${value}`).join('; ');
      const hasCookie = Object.keys(headers).some((key) => key.toLowerCase() === 'cookie');
      if (!hasCookie) headers['Cookie'] = cookieHeader;
    }
    const url = new URL(urlText);
    // Params 表格与 URL 中会带同一份参数：用 set 覆盖同名键，避免 ?a=1&a=1 重复
    for (const [key, value] of query) url.searchParams.set(key, value);

    const body = ['GET', 'HEAD'].includes(method)
      ? { payload: undefined, contentType: null }
      : buildBody(request.body, variables, ctx);
    if (body.contentType && !Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) {
      headers['Content-Type'] = body.contentType;
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body.payload,
      signal: AbortSignal.timeout(timeout),
      redirect: 'follow',
    });
    const { buffer, text } = await readBodyLimited(response, MAX_RESPONSE_BYTES);
    const responseHeaders = {};
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });
    if (typeof response.headers.getSetCookie === 'function') {
      const cookies = response.headers.getSetCookie();
      if (cookies.length) responseHeaders['set-cookie'] = cookies.join('\n');
    }

    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      url: response.url,
      timeMs: Date.now() - started,
      size: buffer.length,
      headers: responseHeaders,
      contentType: response.headers.get('content-type') || '',
      body: text,
    };
  } catch (error) {
    let message = error.message || String(error);
    if (error.name === 'TimeoutError' || error.name === 'AbortError') message = `请求超时（${timeout}ms）`;
    if (error.cause && error.cause.code) message = `${message} (${error.cause.code})`;
    return {
      ok: false,
      error: message,
      url: urlText,
      timeMs: Date.now() - started,
      size: 0,
      headers: {},
      contentType: '',
      body: '',
    };
  }
}

module.exports = { sendRequest, interpolate, resolveBuiltin };
