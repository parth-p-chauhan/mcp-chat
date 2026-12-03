import { useEffect, useRef, useState } from 'react'
import { api, type Task, type ToolCall } from './api'
import { TaskList } from './components/TaskList.tsx'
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
  // Context published by an MCP App via ui/update-model-context. It is sent
  // along with the next chat turns until the app replaces it.
  const [modelContext, setModelContext] = useState<string | null>(null)
  const sendRef = useRef<(text: string) => Promise<void>>(async () => {})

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

  async function addTask(title: string) {
    setError(null)
    try {
      await api.addTask(title)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add task')
    }
  }

  async function completeTask(id: string) {
    setError(null)
    try {
      await api.completeTask(id)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete task')
    }
  }

  async function send(text: string) {
    if (sending) return
    setError(null)
    const userMessage: UiMessage = { id: nextId(), role: 'user', content: text }
    const history = [...messages, userMessage]
    setMessages(history)
    setSending(true)

    try {
      const result = await api.chat(
        history.map((m) => ({ role: m.role, content: m.content })),
        modelContext,
      )
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: 'assistant',
          content: result.reply,
          toolCalls: result.toolCalls,
        },
      ])
      // Tools may have changed the tasks, so pull the fresh list.
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The assistant did not answer')
    } finally {
      setSending(false)
    }
  }

  // Keep the latest closure available to long-lived MCP App handlers.
  sendRef.current = send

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
        <TaskList tasks={tasks} onAdd={addTask} onComplete={completeTask} />
        <Chat
          messages={messages}
          onSend={send}
          sending={sending}
          onTasksChanged={() => void refresh()}
          onAppMessage={(text) => void sendRef.current(text)}
          onModelContext={setModelContext}
        />
      </main>

      <footer className="footer">
        Both the buttons and the assistant call the same MCP tools. One store, two clients.
        Inline task views are MCP Apps rendered in a sandboxed iframe.
      </footer>
    </div>
  )
}
