import { useEffect, useRef, useState } from 'react'
import {
  AppBridge,
  PostMessageTransport,
  type McpUiResourceCsp,
  type McpUiResourcePermissions,
} from '@modelcontextprotocol/ext-apps/app-bridge'
import type { CallToolResult, ReadResourceResult } from '@modelcontextprotocol/sdk/types.js'
import { api, type ToolResult } from '../api'

type Props = {
  resourceUri: string
  toolName: string
  args: Record<string, unknown>
  result: ToolResult
  onTasksChanged: () => void
  onAppMessage: (text: string) => void
  onModelContext: (text: string | null) => void
}

type Status = 'loading' | 'ready' | 'error'

const SANDBOX_URL = import.meta.env.VITE_SANDBOX_URL ?? 'http://localhost:3000/sandbox.html'
const HOST_INFO = { name: 'mcp-todo-web', version: '1.0.0' }

function textFromBlocks(blocks: ReadonlyArray<{ type: string; text?: string }>): string {
  return blocks
    .map((block) => (block.type === 'text' ? (block.text ?? '') : ''))
    .filter(Boolean)
    .join('\n')
}

/**
 * Host side of an MCP App.
 *
 * The iframe points at the sandbox proxy on the API origin. AppBridge speaks
 * JSON-RPC to the proxy, which relays to the untrusted view. Tool calls and
 * resource reads are proxied back through Hono so the MCP client stays
 * server-side.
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
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState<string | null>(null)

  // The bridge handlers outlive a render, but they must always call the latest
  // callbacks (which close over the current chat state).
  const callbacks = useRef({ onTasksChanged, onAppMessage, onModelContext })
  callbacks.current = { onTasksChanged, onAppMessage, onModelContext }

  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe) return
    // Alias with a non-null type so the async closure below keeps the
    // narrowing (TypeScript does not carry it into nested functions).
    const frame: HTMLIFrameElement = iframe

    let cancelled = false
    let bridge: AppBridge | null = null
    let sandboxListener: ((event: MessageEvent) => void) | null = null
    let readyTimer: ReturnType<typeof setTimeout> | undefined

    async function start() {
      setStatus('loading')
      setError(null)

      try {
        const resource = await api.uiResource(resourceUri)
        if (cancelled) return

        frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms')

        const sandboxReady = new Promise<void>((resolve, reject) => {
          sandboxListener = (event: MessageEvent) => {
            if (
              event.source === frame.contentWindow &&
              event.data?.method === 'ui/notifications/sandbox-proxy-ready'
            ) {
              resolve()
            }
          }
          window.addEventListener('message', sandboxListener)
          readyTimer = setTimeout(
            () => reject(new Error('The MCP App sandbox did not become ready.')),
            10000,
          )
        })

        const sandboxUrl = new URL(SANDBOX_URL)
        sandboxUrl.searchParams.set('csp', JSON.stringify(resource.csp ?? {}))
        frame.src = sandboxUrl.toString()

        await sandboxReady
        if (cancelled) return

        const appBridge = new AppBridge(
          null,
          HOST_INFO,
          {
            openLinks: {},
            serverTools: {},
            serverResources: {},
            logging: {},
            updateModelContext: { text: {} },
          },
          {
            hostContext: {
              theme: 'dark',
              platform: 'web',
              displayMode: 'inline',
              availableDisplayModes: ['inline'],
              containerDimensions: { maxWidth: 640, maxHeight: 760 },
            },
          },
        )
        bridge = appBridge

        appBridge.oncalltool = async (params) => {
          const toolResult = await api.mcpCallTool(
            params.name,
            (params.arguments ?? {}) as Record<string, unknown>,
          )
          callbacks.current.onTasksChanged()
          return toolResult as CallToolResult
        }

        appBridge.onreadresource = async (params) =>
          (await api.readMcpResource(params.uri)) as ReadResourceResult

        appBridge.onmessage = async (params) => {
          const text = textFromBlocks(params.content)
          if (text) callbacks.current.onAppMessage(text)
          return {}
        }

        appBridge.onupdatemodelcontext = async (params) => {
          const text = textFromBlocks(params.content ?? [])
          callbacks.current.onModelContext(text || null)
          return {}
        }

        appBridge.onopenlink = async ({ url }) => {
          window.open(url, '_blank', 'noopener,noreferrer')
          return {}
        }

        appBridge.onrequestdisplaymode = async () => ({ mode: 'inline' as const })

        appBridge.onsizechange = ({ height, width }) => {
          if (typeof height === 'number') {
            frame.style.height = `${Math.max(180, Math.min(height + 8, 760))}px`
          }
          if (typeof width === 'number') {
            frame.style.width = '100%'
          }
        }

        const initialized = new Promise<void>((resolve) => {
          appBridge.oninitialized = () => resolve()
        })

        await appBridge.connect(
          new PostMessageTransport(frame.contentWindow!, frame.contentWindow!),
        )
        if (cancelled) return

        await appBridge.sendSandboxResourceReady({
          html: resource.html,
          csp: resource.csp as McpUiResourceCsp,
          permissions: resource.permissions as McpUiResourcePermissions,
        })

        await initialized
        if (cancelled) return

        appBridge.sendToolInput({ arguments: args })
        appBridge.sendToolResult(result as CallToolResult)
        setStatus('ready')
      } catch (err) {
        if (cancelled) return
        setStatus('error')
        setError(err instanceof Error ? err.message : 'Could not render the MCP App.')
      }
    }

    void start()

    return () => {
      cancelled = true
      if (sandboxListener) window.removeEventListener('message', sandboxListener)
      if (readyTimer) clearTimeout(readyTimer)
      if (bridge) void bridge.teardownResource({}).catch(() => {})
      frame.src = 'about:blank'
    }
    // The tool call that produced this frame is immutable; remount it only if
    // the resource itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resourceUri])

  return (
    <div className="mcp-app">
      <div className="mcp-app-head">
        <span className="mcp-app-dot" />
        <span>MCP App</span>
        <code>{toolName}</code>
        <span className="mcp-app-uri">{resourceUri.replace('ui://', '')}</span>
      </div>
      <div className="mcp-app-body">
        <iframe
          ref={iframeRef}
          className="mcp-app-frame"
          title={`MCP App: ${toolName}`}
          sandbox="allow-scripts allow-same-origin allow-forms"
        />
        {status !== 'ready' && (
          <div className={`mcp-app-overlay ${status}`}>
            {status === 'error' ? (error ?? 'Could not render the app.') : 'Loading app…'}
          </div>
        )}
      </div>
    </div>
  )
}
