import { App } from '@modelcontextprotocol/ext-apps'

type Task = {
  id: string
  title: string
  done: boolean
}

const app = new App(
  { name: 'Todo list', version: '1.0.0' },
  { availableDisplayModes: ['inline'] },
)

const summaryEl = document.getElementById('summary') as HTMLParagraphElement
const tasksEl = document.getElementById('tasks') as HTMLUListElement

function render(tasks: Task[]): void {
  const open = tasks.filter((task) => !task.done).length
  summaryEl.textContent =
    tasks.length === 0
      ? 'No tasks yet'
      : `${tasks.length} task${tasks.length === 1 ? '' : 's'} · ${open} open`

  if (tasks.length === 0) {
    tasksEl.replaceChildren(
      Object.assign(document.createElement('li'), {
        className: 'empty',
        textContent: 'No tasks yet. Ask the assistant to add one.',
      }),
    )
    return
  }

  const ordered = [...tasks].sort((a, b) => Number(a.done) - Number(b.done))
  tasksEl.replaceChildren(
    ...ordered.map((task) => {
      const li = document.createElement('li')
      li.className = task.done ? 'done' : ''

      const title = document.createElement('span')
      title.className = 'title'
      title.textContent = task.title

      const id = document.createElement('span')
      id.className = 'id'
      id.textContent = task.id

      li.append(title, id)
      return li
    }),
  )
}

// The host sends the tasks it already fetched from /api/tasks. This view never
// calls a tool and has no controls; it only renders what the host hands it.
app.ontoolinput = (params) => {
  const tasks = params.arguments?.tasks
  if (Array.isArray(tasks)) render(tasks as Task[])
}

app.connect().catch((err) => {
  summaryEl.textContent = 'Not connected to a host'
  console.error('[todo-view] connect failed:', err)
})
