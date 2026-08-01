#!/usr/bin/env node
// Optional hosted transport for the FabTally Valid MCP server: Streamable
// HTTP (stateless). The stdio server in index.js is the primary/portable
// transport; this exposes the same tools over HTTP for remote MCP clients.
//
// Run:  MCP_HTTP_PORT=8121 node http.js
// Then POST JSON-RPC MCP messages to http://127.0.0.1:8121/mcp
//
// Stateless: a fresh transport+server per request (no session store) — the
// simplest safe mode behind a proxy. Binds 127.0.0.1 by default and holds no key.

import http from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { buildServer } from "./index.js";

const PORT = Number(process.env.MCP_HTTP_PORT || 8121);
const HOST = process.env.MCP_HTTP_HOST || "127.0.0.1";

const httpServer = http.createServer(async (req, res) => {
  if (req.url !== "/mcp") {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not found; POST MCP messages to /mcp" }));
    return;
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  let body;
  try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined; }
  catch { res.writeHead(400, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "invalid JSON" })); return; }

  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  } catch (e) {
    if (!res.headersSent) { res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ error: String(e) })); }
  }
});

httpServer.listen(PORT, HOST, () => {
  console.error(`fabtally-valid-mcp: streamable-http server on http://${HOST}:${PORT}/mcp`);
});
