'use strict';

const http = require('node:http');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { createMcpServer, TOOLS } = require('./mcp-core.cjs');

let server = null;
let currentPort = 0;
let lastError = '';

// 请求体上限：防止恶意/异常客户端用超大 body 耗尽内存
const MAX_BODY_BYTES = 5 * 1024 * 1024;

function isLocalHostname(hostname) {
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1' || hostname === '[::1]';
}

// 校验 Host：防御 DNS rebinding（恶意网页把域名解析到 127.0.0.1 后，浏览器发出的 Host 是该域名）
function isAllowedHost(host) {
  if (!host) return false;
  try {
    return isLocalHostname(new URL(`http://${host}`).hostname);
  } catch {
    return false;
  }
}

// 校验 Origin：无 Origin 的原生 MCP 客户端/curl 放行；浏览器来源只允许本机。
// 'null'（沙箱 iframe / file://）拒绝。
function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (origin === 'null') return false;
  try {
    return isLocalHostname(new URL(origin).hostname);
  } catch {
    return false;
  }
}

function status() {
  const running = Boolean(server && server.listening);
  return {
    running,
    port: currentPort,
    endpoint: running ? `http://127.0.0.1:${currentPort}/mcp` : '',
    // 启动失败原因（如端口被占用），供界面提示；运行中不显示
    error: running ? '' : lastError,
  };
}

async function handleMcpRequest(req, res) {
  // 只回显本机来源，杜绝任意 Origin 反射；非浏览器客户端通常不带 Origin，不受影响
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, MCP-Protocol-Version');

  // Host 必须是本机地址，否则拒绝（DNS rebinding 防护）
  if (!isAllowedHost(req.headers.host)) {
    res
      .writeHead(403, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Forbidden host' }, id: null }));
    return;
  }
  // 带浏览器来源但不在白名单：直接拒绝，避免恶意网页调用本地工具
  if (origin && !isAllowedOrigin(origin)) {
    res
      .writeHead(403, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Forbidden origin' }, id: null }));
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204).end();
    return;
  }
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname !== '/mcp') {
    res.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Not found' }));
    return;
  }
  if (req.method !== 'POST') {
    res
      .writeHead(405, { 'Allow': 'POST, OPTIONS', 'Content-Type': 'application/json' })
      .end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null }));
    return;
  }

  // 攒 Buffer 后一次性解码：逐 chunk 用 `body += chunk` 会在多字节 UTF-8 字符
  // 被 TCP 分包截断时产生 U+FFFD 替换字符，导致含中文的请求随机 JSON 解析失败。
  const chunks = [];
  let totalBytes = 0;
  let tooLarge = false;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      tooLarge = true;
      break;
    }
    chunks.push(chunk);
  }
  if (tooLarge) {
    res
      .writeHead(413, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Payload too large' }, id: null }));
    return;
  }
  const body = Buffer.concat(chunks).toString('utf8');
  let parsed;
  try {
    parsed = body ? JSON.parse(body) : {};
  } catch {
    res
      .writeHead(400, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' }, id: null }));
    return;
  }

  const mcpServer = createMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => {
    transport.close().catch(() => {});
    mcpServer.close().catch(() => {});
  });
  try {
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, parsed);
  } catch (error) {
    process.stderr.write(`[mcp-http] ${error.stack || error.message}\n`);
    if (!res.headersSent) {
      res
        .writeHead(500, { 'Content-Type': 'application/json' })
        .end(
          JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: error.message }, id: parsed.id ?? null }),
        );
    }
  }
}

async function start(port) {
  if (server && server.listening) {
    if (server.address().port === port) return status();
    await stop();
  }
  const target = Number(port) || 3333;
  const instance = http.createServer((req, res) => {
    handleMcpRequest(req, res).catch((error) => {
      process.stderr.write(`[mcp-http] ${error.stack || error.message}\n`);
      if (!res.headersSent) res.writeHead(500).end('Internal error');
    });
  });
  try {
    await new Promise((resolve, reject) => {
      instance.once('error', reject);
      instance.listen(target, '127.0.0.1', resolve);
    });
  } catch (error) {
    lastError = error.code === 'EADDRINUSE' ? `端口 ${target} 已被占用` : error.message;
    throw error;
  }
  server = instance;
  currentPort = target;
  lastError = '';
  return status();
}

async function stop() {
  lastError = '';
  if (!server) return status();
  const instance = server;
  server = null;
  await new Promise((resolve) => instance.close(() => resolve()));
  return status();
}

module.exports = { start, stop, status, TOOLS };
