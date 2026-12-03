import { useState } from 'react'
import type { Task } from '../api'

type Props = {
  tasks: Task[]
  onAdd: (title: string) => Promise<void>
  onComplete: (id: string) => Promise<void>
}

export function TaskList({ tasks, onAdd, onComplete }: Props) {
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const value = title.trim()
    if (!value) return
    setBusy(true)
    try {
      await onAdd(value)
      setTitle('')
    } finally {
      setBusy(false)
    }
  }

  const open = tasks.filter((t) => !t.done)
  const done = tasks.filter((t) => t.done)
  const ordered = [...open, ...done]

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Tasks</h2>
        <span className="count">{open.length} open</span>
      </div>

      <form className="add-form" onSubmit={submit}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a task…"
          aria-label="New task title"
        />
        <button type="submit" disabled={busy || !title.trim()}>
          Add
        </button>
      </form>

      <ul className="task-list">
        {ordered.length === 0 && <li className="empty">No tasks yet.</li>}
        {ordered.map((task) => (
          <li key={task.id} className={task.done ? 'task done' : 'task'}>
            <label>
              <input
                type="checkbox"
                checked={task.done}
                disabled={task.done}
                onChange={() => void onComplete(task.id)}
              />
              <span className="task-title">{task.title}</span>
            </label>
            <span className="task-id">{task.id}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
