import './env.js'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import {
  callTool,
  callToolRaw,
  listTools,
  readResource,
  toolUiUri,
  UI_MIME_TYPE,
} from './mcp.js'
import { chat, type ChatMessage } from './llm.js'
import { buildSandboxCsp, parseCsp, sandboxHtml, sandboxScript } from './sandbox.js'

type Task = {
  id: string
  title: string
  done: boolean
  createdAt: string
}

type ResourceUiMeta = {
  ui?: {
    csp?: unknown
    permissions?: unknown
    prefersBorder?: boolean
  }
}

const app = new Hono()

app.use('*', cors())

app.get('/health', (c) => c.json({ ok: true, service: 'api' }))

// --- Tasks -----------------------------------------------------------------
// These REST handlers are thin wrappers around MCP tools. React and the LLM
// both mutate the same store through the same tool layer.

app.get('/api/tasks', async (c) => c.json(await callTool<Task[]>('list_tasks')))

app.post('/api/tasks', async (c) => {
  const body = await c.req.json<{ title?: string }>().catch(() => ({}) as { title?: string })
  const title = body.title?.trim()
  if (!title) return c.json({ error: 'title is required' }, 400)

  try {
    return c.json(await callTool<Task>('add_task', { title }))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'add_task failed' }, 502)
  }
})

app.patch('/api/tasks/:id/complete', async (c) => {
  try {
    return c.json(await callTool<Task>('complete_task', { id: c.req.param('id') }))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'complete_task failed' }, 404)
  }
})

// --- Discovery -------------------------------------------------------------

app.get('/api/tools', async (c) => {
  const tools = await listTools()
  return c.json(
    tools.map((t) => ({
      name: t.name,
      description: t.description,
      uiResourceUri: toolUiUri(t),
    })),
  )
})

// --- MCP App bridge --------------------------------------------------------
// The browser-side AppBridge proxies the view's tool calls and resource reads
// through these endpoints. The MCP client stays in this process.

app.post('/api/mcp/tools/call', async (c) => {
  const body = await c.req
    .json<{ name?: string; arguments?: Record<string, unknown> }>()
    .catch(() => ({}) as { name?: string; arguments?: Record<string, unknown> })

  if (!body.name) return c.json({ error: 'name is required' }, 400)

  try {
    // Return the raw CallToolResult (content + structuredContent + isError).
    // The view needs all three; the typed REST funnel below would drop two.
    return c.json(await callToolRaw(body.name, body.arguments ?? {}))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'tools/call failed' }, 502)
  }
})

app.post('/api/mcp/resources/read', async (c) => {
  const body = await c.req.json<{ uri?: string }>().catch(() => ({}) as { uri?: string })
  if (!body.uri) return c.json({ error: 'uri is required' }, 400)

  try {
    return c.json(await readResource(body.uri))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'resources/read failed' }, 502)
  }
})

app.get('/api/mcp/ui-resource', async (c) => {
  const uri = c.req.query('uri')
  if (!uri) return c.json({ error: 'uri is required' }, 400)

  try {
    const result = await readResource(uri)
    const content = result.contents[0]
    if (!content) return c.json({ error: 'resource has no contents' }, 404)
    if (content.mimeType !== UI_MIME_TYPE) {
      return c.json({ error: `unsupported MIME type: ${content.mimeType ?? 'unknown'}` }, 415)
    }

    const html =
      'blob' in content ? Buffer.from(content.blob, 'base64').toString('utf8') : content.text
    const meta = (content._meta ?? {}) as ResourceUiMeta
    const ui = meta.ui ?? {}

    return c.json({
      uri: content.uri,
      mimeType: content.mimeType,
      html,
      csp: ui.csp ?? {},
      permissions: ui.permissions ?? {},
      prefersBorder: ui.prefersBorder ?? false,
    })
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'could not read UI resource' }, 502)
  }
})

// --- Sandbox ---------------------------------------------------------------
// A web host must embed MCP Apps through a sandbox on a different origin.
// The chat UI runs on :5173 and loads this document from :3000.

app.get('/sandbox.html', (c) => {
  const csp = parseCsp(c.req.query('csp'))
  c.header('Content-Security-Policy', buildSandboxCsp(csp))
  c.header('Cache-Control', 'no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  return c.html(sandboxHtml)
})

app.get('/sandbox.js', (c) => {
  c.header('Content-Type', 'text/javascript; charset=utf-8')
  c.header('Cache-Control', 'no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  return c.body(sandboxScript)
})

// --- Conversation ----------------------------------------------------------

app.post('/api/chat', async (c) => {
  const body = await c.req
    .json<{ messages?: ChatMessage[]; context?: string }>()
    .catch(() => ({}) as { messages?: ChatMessage[]; context?: string })
  if (!body.messages?.length) return c.json({ error: 'messages is required' }, 400)

  try {
    return c.json(await chat(body.messages, body.context))
  } catch (err) {
    console.error('[api] chat failed:', err)
    return c.json({ error: err instanceof Error ? err.message : 'chat failed' }, 502)
  }
})

const port = Number(process.env.PORT ?? 3000)

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`[api] listening on http://localhost:${info.port}`)
})
