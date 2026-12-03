import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { registerTools } from './tools.js'
import { registerTodoView } from './ui.js'

const PORT = Number(process.env.PORT ?? 3001)

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

async function handleMcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  // Stateless: a fresh McpServer + transport per request. Task state lives in
  // store.ts, so nothing is lost between requests.
  const server = new McpServer({ name: 'todo-mcp', version: '1.0.0' })
  registerTools(server)
  registerTodoView(server)

  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })

  res.on('close', () => {
    void transport.close()
    void server.close()
  })

  await server.connect(transport)
  await transport.handleRequest(req, res)
}

const httpServer = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)

    if (url.pathname === '/health') {
      send(res, 200, { ok: true, service: 'mcp-server' })
      return
    }

    if (url.pathname !== '/mcp') {
      send(res, 404, { error: 'Not found. The MCP endpoint is POST /mcp' })
      return
    }

    if (req.method !== 'POST') {
      send(res, 405, {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32000,
          message: 'Method not allowed. This stateless server only accepts POST /mcp.',
        },
      })
      return
    }

    await handleMcp(req, res)
  })().catch((err) => {
    console.error('[mcp] request failed:', err)
    if (!res.headersSent) send(res, 500, { error: 'Internal server error' })
  })
})

httpServer.listen(PORT, () => {
  console.log(`[mcp] todo server listening on http://localhost:${PORT}/mcp`)
})
