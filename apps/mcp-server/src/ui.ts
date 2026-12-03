import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { registerAppResource } from '@modelcontextprotocol/ext-apps/server'
import { createUIResource } from '@mcp-ui/server'

/** The `ui://` URI a tool points at via `_meta.ui.resourceUri`. */
export const TODO_VIEW_URI = 'ui://todo/list.html'

const VIEW_PATH = fileURLToPath(new URL('../dist/ui/list.html', import.meta.url))

const uiMeta = { prefersBorder: true } as const

/**
 * Serve the todo view as an MCP Apps resource built with `@mcp-ui/server`.
 *
 * `createUIResource` sets the `text/html;profile=mcp-app` MIME type and builds
 * the resource payload; we still own the HTML itself. The view is built from
 * `ui/` by `pnpm build:ui`; reading the bundle on demand means a `vite build
 * --watch` in dev is picked up without restarting the server.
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

      const { resource } = createUIResource({
        uri: TODO_VIEW_URI,
        content: { type: 'rawHtml', htmlString: html },
        encoding: 'text',
        metadata: { ui: uiMeta },
      })

      return { contents: [resource] }
    },
  )
}
