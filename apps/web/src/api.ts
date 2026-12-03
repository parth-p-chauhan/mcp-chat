export type Task = {
  id: string
  title: string
  done: boolean
  createdAt: string
}

export type ToolCall = {
  name: string
  args: Record<string, unknown>
  result: unknown
}

export type ChatResponse = {
  reply: string
  toolCalls: ToolCall[]
}

export type ChatMessage = { role: 'user' | 'assistant'; content: string }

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

  chat: (messages: ChatMessage[]) =>
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages }),
    }).then((r) => json<ChatResponse>(r)),

  /** Raw resource read used by AppRenderer to load the UI bundle. */
  readMcpResource: (uri: string) =>
    fetch('/api/mcp/resources/read', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ uri }),
    }).then((r) => json<McpResourceResult>(r)),
}
