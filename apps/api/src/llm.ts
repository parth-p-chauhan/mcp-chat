import './env.js'
import OpenAI from 'openai'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { callToolRaw, listTools, resultText, toolUiUri, toolVisibleToModel } from './mcp.js'

const MODEL = process.env.LLM_MODEL ?? 'gpt-4o-mini'
const MAX_STEPS = 6

let client: OpenAI | null = null

function llm(): OpenAI {
  if (!client) {
    client = new OpenAI({
      baseURL: process.env.LLM_BASE_URL,
      apiKey: process.env.LLM_API_KEY ?? 'not-needed',
    })
  }
  return client
}

export type ChatMessage = { role: 'user' | 'assistant'; content: string }

export type ToolCallTrace = {
  name: string
  args: Record<string, unknown>
  result: unknown
  /** Raw MCP result, forwarded to the MCP App view by the browser host. */
  rawResult: CallToolResult
  /** Present when the tool declares `_meta.ui.resourceUri`. */
  ui?: { resourceUri: string }
}

export type ChatResponse = {
  reply: string
  toolCalls: ToolCallTrace[]
}

const SYSTEM_PROMPT = `You are the assistant inside a small task manager.
Use the provided tools to read and change tasks. Prefer doing the action over explaining how to do it.
After adding or completing a task, call list_tasks once so the inline view shows the updated list.
Keep replies short and friendly. If you change tasks, confirm what changed.`

/**
 * Tool schemas are discovered from the MCP server at call time, not hardcoded.
 * Adding a tool to the MCP server automatically gives the model access to it.
 * The second map carries the MCP App link separately, so the model never sees
 * UI metadata it cannot use.
 */
async function toolsetForModel() {
  const tools = (await listTools()).filter(toolVisibleToModel)
  return {
    tools: tools.map((tool) => ({
      type: 'function' as const,
      function: {
        name: tool.name,
        description: tool.description ?? '',
        parameters: (tool.inputSchema ?? {
          type: 'object',
          properties: {},
        }) as Record<string, unknown>,
      },
    })),
    uiByTool: new Map(tools.map((tool) => [tool.name, toolUiUri(tool)])),
  }
}

export async function chat(history: ChatMessage[], context?: string): Promise<ChatResponse> {
  const { tools, uiByTool } = await toolsetForModel()
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...(context ? [{ role: 'system' as const, content: `Context from the UI:\n${context}` }] : []),
    ...history.map(
      (m) => ({ role: m.role, content: m.content }) as OpenAI.Chat.ChatCompletionMessageParam,
    ),
  ]
  const trace: ToolCallTrace[] = []

  for (let step = 0; step < MAX_STEPS; step++) {
    const completion = await llm().chat.completions.create({
      model: MODEL,
      messages,
      tools,
      temperature: 0.2,
    })

    const message = completion.choices[0]?.message
    if (!message) throw new Error('Model returned an empty response')

    messages.push(message)

    if (!message.tool_calls?.length) {
      return { reply: message.content ?? '', toolCalls: trace }
    }

    for (const call of message.tool_calls) {
      if (call.type !== 'function') continue

      const args = call.function.arguments
        ? (JSON.parse(call.function.arguments) as Record<string, unknown>)
        : {}

      let rawResult: CallToolResult
      let content: string
      try {
        rawResult = await callToolRaw(call.function.name, args)
        content = resultText(rawResult)
      } catch (err) {
        content = err instanceof Error ? err.message : String(err)
        rawResult = {
          content: [{ type: 'text', text: content }],
          isError: true,
        }
      }

      let result: unknown = content
      try {
        result = JSON.parse(content)
      } catch {
        // Tool returned a plain sentence; keep it as the display value.
      }

      const resourceUri = uiByTool.get(call.function.name)
      trace.push({
        name: call.function.name,
        args,
        result,
        rawResult,
        ...(resourceUri ? { ui: { resourceUri } } : {}),
      })
      messages.push({ role: 'tool', tool_call_id: call.id, content })
    }
  }

  return {
    reply: 'I stopped after too many tool calls. Try a smaller request.',
    toolCalls: trace,
  }
}
