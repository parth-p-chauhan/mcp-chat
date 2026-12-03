import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { createUIResource, RESOURCE_MIME_TYPE } from '@mcp-ui/server'

/** The one UI resource this server exposes. */
export const TODO_VIEW_URI = 'ui://todo/list.html'

const VIEW_PATH = fileURLToPath(new URL('../dist/ui/list.html', import.meta.url))

/**
 * Register the read-only todo list as an MCP-UI resource.
 *
 * The view is built from `ui/` by `pnpm build:ui`; reading the bundle on demand
 * means a `vite build --watch` in dev is picked up without restarting. The host
 * loads it directly by URI — no tool points at it.
 */
export function registerTodoView(server: McpServer): void {
  server.registerResource(
    'Todo list view',
    TODO_VIEW_URI,
    {
      description: 'Read-only task list',
      mimeType: RESOURCE_MIME_TYPE,
    },
    async () => {
      let html: string
      try {
        html = await readFile(VIEW_PATH, 'utf8')
      } catch {
        throw new Error(
          `Missing MCP App bundle at ${VIEW_PATH}. Run "pnpm --filter @mcp-poc/mcp-server build:ui" first.`,
        )
      }

      const { resource } = createUIResource({
        uri: TODO_VIEW_URI,
        content: { type: 'rawHtml', htmlString: html },
        encoding: 'text',
      })

      return { contents: [resource] }
    },
  )
}
