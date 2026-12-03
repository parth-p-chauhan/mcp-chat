import './env.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type {
  CallToolResult,
  ReadResourceResult,
  Tool,
} from '@modelcontextprotocol/sdk/types.js'

const MCP_URL = process.env.MCP_URL ?? 'http://localhost:3001/mcp'

export const UI_EXTENSION = 'io.modelcontextprotocol/ui'
export const UI_MIME_TYPE = 'text/html;profile=mcp-app'

let clientPromise: Promise<Client> | null = null

async function connect(): Promise<Client> {
  const client = new Client(
    { name: 'hono-bridge', version: '1.0.0' },
    {
      capabilities: {
        // Tell the MCP server this client can host MCP Apps. Servers may use
        // this to decide whether to register UI-enabled tools.
        extensions: {
          [UI_EXTENSION]: { mimeTypes: [UI_MIME_TYPE] },
        },
      },
    },
  )
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL))
  await client.connect(transport)
  console.log(`[api] connected to MCP server at ${MCP_URL}`)
  return client
}

/** Lazily connect once and reuse the same client for every request. */
export function getMcpClient(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = connect().catch((err) => {
      clientPromise = null
      throw err
    })
  }
  return clientPromise
}

export async function listTools(): Promise<Tool[]> {
  const client = await getMcpClient()
  const { tools } = await client.listTools()
  return tools
}

export function resultText(result: CallToolResult): string {
  return result.content
    .map((item) => (item.type === 'text' ? item.text : ''))
    .filter(Boolean)
    .join('\n')
}

type ToolUiMeta = {
  ui?: {
    resourceUri?: string
    visibility?: Array<'model' | 'app'>
  }
  // Deprecated flat form, still emitted by older servers.
  'ui/resourceUri'?: string
}

/** Read the UI resource link from a tool's `_meta`, supporting both forms. */
export function toolUiUri(tool: Pick<Tool, '_meta'>): string | undefined {
  const meta = tool._meta as ToolUiMeta | undefined
  return meta?.ui?.resourceUri ?? meta?.['ui/resourceUri']
}

/** Tools marked `visibility: ["app"]` are for the inline UI, not the model. */
export function toolVisibleToModel(tool: Pick<Tool, '_meta'>): boolean {
  const visibility = (tool._meta as ToolUiMeta | undefined)?.ui?.visibility
  return !visibility || visibility.includes('model')
}

/**
 * The untouched MCP result. The AppBridge needs `structuredContent`, `_meta`
 * and `isError`, so it cannot go through the JSON-parsing funnel below.
 */
export async function callToolRaw(
  name: string,
  args: Record<string, unknown> = {},
): Promise<CallToolResult> {
  const client = await getMcpClient()
  return (await client.callTool({ name, arguments: args })) as CallToolResult
}

export async function readResource(uri: string): Promise<ReadResourceResult> {
  const client = await getMcpClient()
  return (await client.readResource({ uri })) as ReadResourceResult
}

/**
 * The single funnel every REST caller goes through: REST handlers and the LLM
 * loop both end up here. That is what makes the MCP layer the real application
 * API.
 */
export async function callTool<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const result = await callToolRaw(name, args)
  const text = resultText(result)

  if (result.isError) {
    throw new Error(text || `Tool "${name}" failed`)
  }
  return JSON.parse(text) as T
}
