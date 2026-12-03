import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { addTask, completeTask, listTasks } from './store.js'

// Every tool returns JSON text. Models handle this fine, and it keeps the
// contract with the caller (our Hono bridge) trivial to parse.
const json = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
})

export function registerTools(server: McpServer): void {
  server.registerTool(
    'list_tasks',
    {
      title: 'List tasks',
      description: 'List every task with its id, title and whether it is done.',
      inputSchema: {},
    },
    async () => json(listTasks()),
  )

  server.registerTool(
    'add_task',
    {
      title: 'Add task',
      description: 'Create a new task with the given title. Returns the created task.',
      inputSchema: {
        title: z.string().min(1).describe('Short description of the task'),
      },
    },
    async ({ title }) => json(addTask(title)),
  )

  server.registerTool(
    'complete_task',
    {
      title: 'Complete task',
      description: 'Mark an existing task as done, using its id (for example "t1").',
      inputSchema: {
        id: z.string().describe('The task id, for example "t1"'),
      },
    },
    async ({ id }) => {
      const task = completeTask(id)
      if (!task) {
        return {
          content: [{ type: 'text' as const, text: `No task with id "${id}"` }],
          isError: true,
        }
      }
      return json(task)
    },
  )
}
