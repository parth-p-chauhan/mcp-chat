export type Task = {
  id: string
  title: string
  done: boolean
  createdAt: string
}

/** The subset of an MCP CallToolResult the host forwards to a view. */
export type ToolResult = {
  content?: Array<{ type: string; text?: string; [key: string]: unknown }>
  structuredContent?: unknown
  isError?: boolean
  _meta?: Record<string, unknown>
}

export type ToolCall = {
  name: string
  args: Record<string, unknown>
  result: unknown
  rawResult?: ToolResult
  ui?: { resourceUri: string }
}

export type ChatResponse = {
  reply: string
  toolCalls: ToolCall[]
}

export type ChatMessage = { role: 'user' | 'assistant'; content: string }

export type UiResource = {
  uri: string
  mimeType: string
  html: string
  csp: unknown
  permissions: unknown
  prefersBorder: boolean
}

export type McpResourceResult = {
  contents: Array<{
    uri: string
    mimeType?: string
    text?: string
    blob?: string
    _meta?: Record<string, unknown>
  }>
}

async function json<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`)
  }
  return data as T
}

export const api = {
  tasks: () => fetch('/api/tasks').then((r) => json<Task[]>(r)),

  addTask: (title: string) =>
    fetch('/api/tasks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title }),
    }).then((r) => json<Task>(r)),

  completeTask: (id: string) =>
    fetch(`/api/tasks/${id}/complete`, { method: 'PATCH' }).then((r) => json<Task>(r)),

  chat: (messages: ChatMessage[], context?: string | null) =>
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages, context: context ?? undefined }),
    }).then((r) => json<ChatResponse>(r)),

  /** Raw tool call used by the MCP App bridge (keeps structuredContent). */
  mcpCallTool: (name: string, args: Record<string, unknown>) =>
    fetch('/api/mcp/tools/call', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, arguments: args }),
    }).then((r) => json<ToolResult>(r)),

  /** Raw resource read used by the MCP App bridge. */
  readMcpResource: (uri: string) =>
    fetch('/api/mcp/resources/read', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uri }),
    }).then((r) => json<McpResourceResult>(r)),

  /** Normalised `ui://` resource: HTML plus the sandbox metadata. */
  uiResource: (uri: string) =>
    fetch(`/api/mcp/ui-resource?uri=${encodeURIComponent(uri)}`).then((r) => json<UiResource>(r)),
}
