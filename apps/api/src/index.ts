import './env.js'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { callTool, listTools, readResource } from './mcp.js'
import { chat, type ChatMessage } from './llm.js'
import { buildSandboxCsp, parseCsp, sandboxHtml, sandboxScript } from './sandbox.js'

type Task = {
  id: string
  title: string
  done: boolean
  createdAt: string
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
  return c.json(tools.map((t) => ({ name: t.name, description: t.description })))
})

// --- MCP App resource ------------------------------------------------------
// The browser-side AppRenderer reads the view HTML through this endpoint. The
// MCP client stays in this process; the view never calls a tool.

app.post('/api/mcp/resources/read', async (c) => {
  const body = await c.req.json<{ uri?: string }>().catch(() => ({}) as { uri?: string })
  if (!body.uri) return c.json({ error: 'uri is required' }, 400)

  try {
    return c.json(await readResource(body.uri))
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'resources/read failed' }, 502)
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
    .json<{ messages?: ChatMessage[] }>()
    .catch(() => ({}) as { messages?: ChatMessage[] })
  if (!body.messages?.length) return c.json({ error: 'messages is required' }, 400)

  try {
    return c.json(await chat(body.messages))
  } catch (err) {
    console.error('[api] chat failed:', err)
    return c.json({ error: err instanceof Error ? err.message : 'chat failed' }, 502)
  }
})

const port = Number(process.env.PORT ?? 3000)

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`[api] listening on http://localhost:${info.port}`)
})
