import { App } from '@modelcontextprotocol/ext-apps'

type Task = {
  id: string
  title: string
  done: boolean
}

type TaskPayload = {
  tasks?: Task[]
  task?: Task
}

// Minimal shape of the MCP CallToolResult we consume. The full type lives in
// the MCP SDK, but keeping this local avoids pulling server types into the
// browser bundle.
type ToolResult = {
  content?: Array<{ type: string; text?: string }>
  structuredContent?: unknown
  isError?: boolean
}

const app = new App(
  { name: 'Todo list view', version: '1.0.0' },
  { availableDisplayModes: ['inline'] },
)

const tasksEl = document.getElementById('tasks') as HTMLUListElement
const summaryEl = document.getElementById('summary') as HTMLParagraphElement
const statusEl = document.getElementById('status') as HTMLParagraphElement
const refreshEl = document.getElementById('refresh') as HTMLButtonElement
const askForm = document.getElementById('ask-form') as HTMLFormElement
const askInput = document.getElementById('ask-input') as HTMLInputElement
const askButton = document.getElementById('ask-button') as HTMLButtonElement

let tasks: Task[] = []
let busy = false
let statusTimer: ReturnType<typeof setTimeout> | undefined

function setStatus(message: string, kind: '' | 'ok' | 'error' = ''): void {
  statusEl.textContent = message
  statusEl.className = `status ${kind}`.trim()
  if (statusTimer) clearTimeout(statusTimer)
  if (message) {
    statusTimer = setTimeout(() => setStatus(''), 4000)
  }
}

function setBusy(next: boolean): void {
  busy = next
  refreshEl.disabled = next
  askButton.disabled = next || !askInput.value.trim()
  for (const box of tasksEl.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    box.disabled = next
  }
}

function applyPayload(payload: TaskPayload | undefined): boolean {
  if (!payload || !Array.isArray(payload.tasks)) return false
  tasks = payload.tasks
  return true
}

function tasksFromText(result: ToolResult): Task[] | undefined {
  const text = result.content?.find((item) => item.type === 'text')?.text
  if (!text) return undefined

  try {
    const parsed: unknown = JSON.parse(text)
    if (Array.isArray(parsed)) return parsed as Task[]
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as TaskPayload).tasks)) {
      return (parsed as TaskPayload).tasks
    }
  } catch {
    // Not JSON: the tool returned a human-readable message. The view keeps the
    // tasks it already has and the status line shows the message.
  }
  return undefined
}

function render(): void {
  const open = tasks.filter((task) => !task.done).length
  summaryEl.textContent =
    tasks.length === 0
      ? 'No tasks yet'
      : `${tasks.length} task${tasks.length === 1 ? '' : 's'} · ${open} open`

  if (tasks.length === 0) {
    tasksEl.replaceChildren(Object.assign(document.createElement('li'), {
      className: 'empty',
      textContent: 'No tasks yet. Ask the assistant to add one.',
    }))
    return
  }

  const ordered = [...tasks].sort((a, b) => Number(a.done) - Number(b.done))
  const rows = ordered.map((task) => {
    const li = document.createElement('li')
    li.className = task.done ? 'task done' : 'task'

    const label = document.createElement('label')
    label.style.display = 'contents'

    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = task.done
    box.disabled = busy
    box.setAttribute('aria-label', `Mark ${task.title} as ${task.done ? 'not done' : 'done'}`)
    box.addEventListener('change', () => {
      void toggleTask(task)
    })

    const title = document.createElement('span')
    title.className = 'task-title'
    title.textContent = task.title

    const id = document.createElement('span')
    id.className = 'task-id'
    id.textContent = task.id

    label.append(box, title)
    li.append(label, id)
    return li
  })

  tasksEl.replaceChildren(...rows)
}

function applyResult(result: ToolResult): void {
  const structured = result.structuredContent as TaskPayload | undefined
  const fromStructured = applyPayload(structured)
  const fromText = fromStructured ? undefined : tasksFromText(result)

  if (fromText) tasks = fromText
  if (fromStructured || fromText) {
    render()
    return
  }

  render()
  if (result.isError) {
    setStatus(result.content?.find((item) => item.type === 'text')?.text ?? 'Tool call failed', 'error')
  }
}

async function callTool(name: string, args: Record<string, unknown>): Promise<void> {
  setBusy(true)
  setStatus('')
  try {
    const result = (await app.callServerTool({ name, arguments: args })) as ToolResult
    applyResult(result)
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Tool call failed', 'error')
  } finally {
    setBusy(false)
    render()
  }
}

async function toggleTask(task: Task): Promise<void> {
  await callTool(task.done ? 'reopen_task' : 'complete_task', { id: task.id })
  setStatus(task.done ? `Reopened ${task.id}` : `Completed ${task.id}`, 'ok')
}

refreshEl.addEventListener('click', () => {
  void callTool('list_tasks', {})
})

askInput.addEventListener('input', () => {
  askButton.disabled = busy || !askInput.value.trim()
})

askForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  const text = askInput.value.trim()
  if (!text || busy) return

  setBusy(true)
  try {
    await app.sendMessage({ role: 'user', content: [{ type: 'text', text }] })
    askInput.value = ''
    setStatus('Sent to the assistant', 'ok')
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Could not send the message', 'error')
  } finally {
    setBusy(false)
  }
})

app.ontoolresult = (result) => {
  applyResult(result as ToolResult)
}

app.connect().catch((err) => {
  summaryEl.textContent = 'Not connected to a host'
  setStatus(err instanceof Error ? err.message : 'Could not connect to the host', 'error')
})

render()
