import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server'

/** The `ui://` URI a tool points at via `_meta.ui.resourceUri`. */
export const TODO_VIEW_URI = 'ui://todo/list.html'

const VIEW_PATH = fileURLToPath(new URL('../dist/ui/list.html', import.meta.url))

const uiMeta = { prefersBorder: true } as const

/**
 * Serve the todo view as a single-file HTML resource. The view is built from
 * `ui/` by `pnpm build:ui`; this callback reads the bundle on demand so a
 * `vite build --watch` in dev is picked up without restarting the server.
 */
export function registerTodoView(server: McpServer): void {
  registerAppResource(
    server,
    'Todo list view',
    TODO_VIEW_URI,
    {
      description: 'Interactive task list with complete and reopen controls',
      _meta: { ui: uiMeta },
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

      return {
        contents: [
          {
            uri: TODO_VIEW_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: html,
            // Content-level metadata takes precedence over the listing-level
            // copy above, per the MCP Apps spec.
            _meta: { ui: uiMeta },
          },
        ],
      }
    },
  )
}
