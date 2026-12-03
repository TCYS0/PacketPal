'use strict';

const { resolveBuiltin } = require('./builtins.cjs');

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
    const raw = await response.arrayBuffer();
    const buffer = Buffer.from(raw);
    const text = buffer.toString('utf8');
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
