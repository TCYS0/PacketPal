'use strict';

const http = require('node:http');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { createMcpServer, TOOLS } = require('./mcp-core.cjs');

let server = null;
let currentPort = 0;
let lastError = '';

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
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version');
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id, MCP-Protocol-Version');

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

  let body = '';
  for await (const chunk of req) body += chunk;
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
