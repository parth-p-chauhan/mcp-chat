import './env.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type {
  CallToolResult,
  ReadResourceResult,
  Tool,
} from '@modelcontextprotocol/sdk/types.js'

const MCP_URL = process.env.MCP_URL ?? 'http://localhost:3001/mcp'

let clientPromise: Promise<Client> | null = null

async function connect(): Promise<Client> {
  const client = new Client({ name: 'hono-bridge', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL))
  await client.connect(transport)
  console.log(`[api] connected to MCP server at ${MCP_URL}`)
  return client
}

/** Lazily connect once and reuse the same client for every request. */
function getMcpClient(): Promise<Client> {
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

export async function readResource(uri: string): Promise<ReadResourceResult> {
  const client = await getMcpClient()
  return (await client.readResource({ uri })) as ReadResourceResult
}

function textFrom(result: CallToolResult): string {
  return result.content
    .map((item) => (item.type === 'text' ? item.text : ''))
    .filter(Boolean)
    .join('\n')
}

/**
 * The single funnel every caller goes through: REST handlers and the LLM loop
 * both end up here. That is what makes the MCP layer the real application API.
 */
export async function callTool<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const client = await getMcpClient()
  const result = (await client.callTool({ name, arguments: args })) as CallToolResult
  const text = textFrom(result)

  if (result.isError) {
    throw new Error(text || `Tool "${name}" failed`)
  }
  return JSON.parse(text) as T
}
