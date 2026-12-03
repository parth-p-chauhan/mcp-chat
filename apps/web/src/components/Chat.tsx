import { useEffect, useRef, useState } from 'react'
import type { UiMessage } from '../App'
import { McpAppFrame } from './McpAppFrame.tsx'

type Props = {
  messages: UiMessage[]
  sending: boolean
  onSend: (text: string) => Promise<void>
  onTasksChanged: () => void
  onAppMessage: (text: string) => void
  onModelContext: (text: string | null) => void
}

export function Chat({
  messages,
  sending,
  onSend,
  onTasksChanged,
  onAppMessage,
  onModelContext,
}: Props) {
  const [draft, setDraft] = useState('')
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || sending) return
    setDraft('')
    await onSend(text)
  }

  return (
    <section className="panel chat">
      <div className="panel-head">
        <h2>Assistant</h2>
        <span className="count">calls the MCP tools for you</span>
      </div>

      <div className="messages">
        {messages.length === 0 && (
          <div className="empty">
            Try “Add a task to buy milk”, then “What’s on my list?”
          </div>
        )}

        {messages.map((message) => (
          <div key={message.id} className={`msg ${message.role}`}>
            <div className="bubble">{message.content}</div>
            {message.toolCalls?.map((call, i) => (
              <div key={i} className="tool-call">
                <div className="tool-chip">
                  <code>{call.name}</code>
                  <span>{summarize(call.args)}</span>
                </div>
                {call.ui?.resourceUri && call.rawResult && (
                  <McpAppFrame
                    resourceUri={call.ui.resourceUri}
                    toolName={call.name}
                    args={call.args}
                    result={call.rawResult}
                    onTasksChanged={onTasksChanged}
                    onAppMessage={onAppMessage}
                    onModelContext={onModelContext}
                  />
                )}
              </div>
            ))}
          </div>
        ))}

        {sending && (
          <div className="msg assistant">
            <div className="bubble typing">thinking…</div>
          </div>
        )}
        <div ref={bottom} />
      </div>

      <form className="chat-form" onSubmit={submit}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={sending ? 'Waiting for the assistant…' : 'Ask or instruct…'}
          disabled={sending}
          aria-label="Message"
        />
        <button type="submit" disabled={sending || !draft.trim()}>
          Send
        </button>
      </form>
    </section>
  )
}

function summarize(args: Record<string, unknown>): string {
  const entries = Object.entries(args)
  if (entries.length === 0) return 'no args'
  return entries.map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(', ')
}
