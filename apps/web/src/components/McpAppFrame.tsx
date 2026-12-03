import { useEffect, useState } from 'react'
import {
  AppRenderer,
  type McpUiHostCapabilities,
  type SandboxConfig,
} from '@mcp-ui/client'
import {
  ErrorCode,
  McpError,
  type ReadResourceResult,
} from '@modelcontextprotocol/sdk/types.js'
import { api, type ToolResult, type UiResource } from '../api'

type Props = {
  resourceUri: string
  toolName: string
  args: Record<string, unknown>
  result: ToolResult
  onTasksChanged: () => void
  onAppMessage: (text: string) => void
  onModelContext: (text: string | null) => void
}

// The sandbox proxy runs on the API origin (:3000), not the chat origin
// (:5173). That origin boundary is what keeps an app out of the host DOM.
const SANDBOX_URL = new URL(
  import.meta.env.VITE_SANDBOX_URL ?? 'http://localhost:3000/sandbox.html',
)

const HOST_INFO = { name: 'mcp-todo-web', version: '1.0.0' }

// Advertise only what this host implements, so apps can feature-detect.
const HOST_CAPABILITIES: McpUiHostCapabilities = {
  openLinks: {},
  serverTools: {},
  serverResources: {},
  logging: {},
  updateModelContext: { text: {} },
}

function textFromBlocks(blocks: ReadonlyArray<{ type: string; text?: string }>): string {
  return blocks
    .map((block) => (block.type === 'text' ? (block.text ?? '') : ''))
    .filter(Boolean)
    .join('\n')
}

/**
 * Host side of an MCP App, using `@mcp-ui/client`'s AppRenderer.
 *
 * AppRenderer owns the AppBridge handshake, sandbox resource loading, tool
 * input/result notifications, and iframe resizing. We only supply the HTML we
 * already fetched through Hono, the sandbox URL, and the handlers that keep
 * the MCP client server-side.
 */
export function McpAppFrame({
  resourceUri,
  toolName,
  args,
  result,
  onTasksChanged,
  onAppMessage,
  onModelContext,
}: Props) {
  const [resource, setResource] = useState<UiResource | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setResource(null)
    setError(null)

    api
      .uiResource(resourceUri)
      .then((next) => {
        if (!cancelled) setResource(next)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load the MCP App.')
        }
      })

    return () => {
      cancelled = true
    }
  }, [resourceUri])

  return (
    <div className="mcp-app">
      <div className="mcp-app-head">
        <span className="mcp-app-dot" />
        <span>MCP App · mcp-ui</span>
        <code>{toolName}</code>
        <span className="mcp-app-uri">{resourceUri.replace('ui://', '')}</span>
      </div>
      <div className="mcp-app-body">
        {resource ? (
          <AppRenderer
            toolName={toolName}
            toolResourceUri={resourceUri}
            html={resource.html}
            sandbox={{
              url: SANDBOX_URL,
              csp: resource.csp as SandboxConfig['csp'],
            }}
            toolInput={args}
            toolResult={result}
            hostInfo={HOST_INFO}
            hostCapabilities={HOST_CAPABILITIES}
            hostContext={{
              theme: 'dark',
              platform: 'web',
              displayMode: 'inline',
              availableDisplayModes: ['inline'],
              containerDimensions: { maxWidth: 640, maxHeight: 760 },
            }}
            onCallTool={async (params) => {
              const toolResult = await api.mcpCallTool(
                params.name,
                (params.arguments ?? {}) as Record<string, unknown>,
              )
              onTasksChanged()
              return toolResult
            }}
            onReadResource={async (params) =>
              (await api.readMcpResource(params.uri)) as ReadResourceResult
            }
            onMessage={async (params) => {
              const text = textFromBlocks(params.content)
              if (text) onAppMessage(text)
              return {}
            }}
            onOpenLink={async ({ url }) => {
              window.open(url, '_blank', 'noopener,noreferrer')
              return {}
            }}
            onFallbackRequest={async (request) => {
              // AppRenderer has no prop for ui/update-model-context (the app
              // doesn't use it today), so handle it here for parity.
              if (request.method === 'ui/update-model-context') {
                const params = request.params as
                  | { content?: Array<{ type: string; text?: string }> }
                  | undefined
                const text = textFromBlocks(params?.content ?? [])
                onModelContext(text || null)
                return {}
              }
              throw new McpError(
                ErrorCode.MethodNotFound,
                `Unsupported method: ${request.method}`,
              )
            }}
            onError={(err) => setError(err.message)}
          />
        ) : (
          <div className={`mcp-app-overlay ${error ? 'error' : ''}`}>
            {error ?? 'Loading app…'}
          </div>
        )}
      </div>
    </div>
  )
}
