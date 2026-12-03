import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { registerAppTool } from '@modelcontextprotocol/ext-apps/server'
import { addTask, completeTask, listTasks, reopenTask } from './store.js'
import { TODO_VIEW_URI } from './ui.js'

// `content` is the model-facing / text-only fallback. `structuredContent` is
// what the MCP App view renders. Keeping both means the tools still work in
// hosts (and with clients) that do not support the UI extension.
function result(value: unknown, structured?: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
    ...(structured ? { structuredContent: structured } : {}),
  }
}

function failed(message: string) {
  return {
    content: [{ type: 'text' as const, text: message }],
    isError: true,
  }
}

export function registerTools(server: McpServer): void {
  registerAppTool(
    server,
    'list_tasks',
    {
      title: 'List tasks',
      description: 'List every task with its id, title and whether it is done.',
      inputSchema: {},
      _meta: { ui: { resourceUri: TODO_VIEW_URI } },
    },
    async () => {
      const tasks = listTasks()
      return result(tasks, { tasks })
    },
  )

  registerAppTool(
    server,
    'add_task',
    {
      title: 'Add task',
      description: 'Create a new task with the given title. Returns the created task.',
      inputSchema: {
        title: z.string().min(1).describe('Short description of the task'),
      },
      _meta: { ui: { visibility: ['model', 'app'] } },
    },
    async ({ title }) => {
      const task = addTask(title)
      return result(task, { task, tasks: listTasks() })
    },
  )

  registerAppTool(
    server,
    'complete_task',
    {
      title: 'Complete task',
      description: 'Mark an existing task as done, using its id (for example "t1").',
      inputSchema: {
        id: z.string().describe('The task id, for example "t1"'),
      },
      _meta: { ui: { visibility: ['model', 'app'] } },
    },
    async ({ id }) => {
      const task = completeTask(id)
      if (!task) return failed(`No task with id "${id}"`)
      return result(task, { task, tasks: listTasks() })
    },
  )

  // App-only tool: hidden from the model, but the view can call it. This is
  // how an inline UI mutates state without going through the LLM.
  registerAppTool(
    server,
    'reopen_task',
    {
      title: 'Reopen task',
      description: 'Mark an existing task as not done. Used by the todo list view.',
      inputSchema: {
        id: z.string().describe('The task id, for example "t1"'),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async ({ id }) => {
      const task = reopenTask(id)
      if (!task) return failed(`No task with id "${id}"`)
      return result(task, { task, tasks: listTasks() })
    },
  )
}
