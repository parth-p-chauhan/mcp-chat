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

  chat: (messages: ChatMessage[]) =>
    fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages }),
    }).then((r) => json<ChatResponse>(r)),
}
