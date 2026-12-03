import { useEffect, useState } from 'react'
import { api, type Task, type ToolCall } from './api'
import { McpAppFrame } from './components/McpAppFrame.tsx'
import { Chat } from './components/Chat.tsx'

export type UiMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  toolCalls?: ToolCall[]
}

let seq = 0
const nextId = () => `m${++seq}`

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [messages, setMessages] = useState<UiMessage[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function refresh() {
    try {
      setTasks(await api.tasks())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load tasks')
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  async function send(text: string) {
    if (sending) return
    setError(null)
    const userMessage: UiMessage = { id: nextId(), role: 'user', content: text }
    const history = [...messages, userMessage]
    setMessages(history)
    setSending(true)

    try {
      const result = await api.chat(history.map((m) => ({ role: m.role, content: m.content })))
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: 'assistant',
          content: result.reply,
          toolCalls: result.toolCalls,
        },
      ])
      // Tools may have changed the tasks, so refresh the MCP App list.
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The assistant did not answer')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>MCP Todo</h1>
          <p className="subtitle">
            React <span className="arrow">→</span> Hono <span className="arrow">→</span> MCP server
          </p>
        </div>
        <span className="badge">learning prototype</span>
      </header>

      {error && <div className="error">{error}</div>}

      <main className="layout">
        <McpAppFrame tasks={tasks} />
        <Chat messages={messages} onSend={send} sending={sending} />
      </main>

      <footer className="footer">
        The task list is a read-only MCP App. The assistant still calls the same MCP tools.
      </footer>
    </div>
  )
}
