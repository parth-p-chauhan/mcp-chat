export type Task = {
  id: string
  title: string
  done: boolean
  createdAt: string
}

// Module-level state. The server is stateless at the HTTP layer, so this array
// is the single source of truth for the whole process. It resets on restart.
const tasks: Task[] = [
  { id: 't1', title: 'Try the chat on the right', done: false, createdAt: new Date().toISOString() },
]
let nextId = 2

export function listTasks(): Task[] {
  return tasks
}

export function addTask(title: string): Task {
  const task: Task = {
    id: `t${nextId++}`,
    title: title.trim(),
    done: false,
    createdAt: new Date().toISOString(),
  }
  tasks.push(task)
  return task
}

export function completeTask(id: string): Task | null {
  const task = tasks.find((t) => t.id === id)
  if (!task) return null
  task.done = true
  return task
}

export function reopenTask(id: string): Task | null {
  const task = tasks.find((t) => t.id === id)
  if (!task) return null
  task.done = false
  return task
}
