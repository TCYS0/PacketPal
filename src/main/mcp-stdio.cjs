#!/usr/bin/env node
'use strict';

// Standalone MCP server (stdio). Shares the same data file with the desktop app.
// All logs go to stderr so stdout stays a clean JSON-RPC channel.
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { createMcpServer } = require('./mcp-core.cjs');

async function main() {
  const server = createMcpServer();
  await server.connect(new StdioServerTransport());
  process.stderr.write('[packetpal] MCP server ready (stdio)\n');
}

main().catch((error) => {
  process.stderr.write(`[packetpal] MCP server failed: ${error.stack || error.message}\n`);
  process.exit(1);
});
