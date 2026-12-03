import { AppRenderer } from '@mcp-ui/client'
import type { ReadResourceResult } from '@modelcontextprotocol/sdk/types.js'
import { api, type Task } from '../api'

// The sandbox proxy runs on the API origin (:3000), not the chat origin
// (:5173). That origin boundary is what keeps the app out of the host DOM.
const SANDBOX_URL = new URL(
  import.meta.env.VITE_SANDBOX_URL ?? 'http://localhost:3000/sandbox.html',
)

/** The one UI resource the MCP server exposes. */
const TODO_VIEW_URI = 'ui://todo/list.html'

/**
 * Render the read-only todo list as an MCP App.
 *
 * `AppRenderer` fetches the HTML from the MCP server (through Hono), hands the
 * tasks to the view as tool input, and manages the sandbox handshake. The view
 * has no controls, so there is no tool-call handler here.
 */
export function McpAppFrame({ tasks }: { tasks: Task[] }) {
  return (
    <AppRenderer
      toolName="list_tasks"
      toolResourceUri={TODO_VIEW_URI}
      sandbox={{ url: SANDBOX_URL }}
      toolInput={{ tasks }}
      onReadResource={async ({ uri }) =>
        (await api.readMcpResource(uri)) as ReadResourceResult
      }
      onError={(err) => console.error('[mcp-app]', err)}
    />
  )
}
