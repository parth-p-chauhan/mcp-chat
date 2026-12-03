import './env.js'
import OpenAI from 'openai'
import { callTool, listTools } from './mcp.js'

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
}

export type ChatResponse = {
  reply: string
  toolCalls: ToolCallTrace[]
}

const SYSTEM_PROMPT = `You are the assistant inside a small task manager.
Use the provided tools to read and change tasks. Prefer doing the action over explaining how to do it.
Keep replies short and friendly. If you change tasks, confirm what changed.`

/**
 * Tool schemas are discovered from the MCP server at call time, not hardcoded.
 * Adding a tool to the MCP server automatically gives the model access to it.
 */
async function toolsForModel() {
  const tools = await listTools()
  return tools.map((tool) => ({
    type: 'function' as const,
    function: {
      name: tool.name,
      description: tool.description ?? '',
      parameters: (tool.inputSchema ?? {
        type: 'object',
        properties: {},
      }) as Record<string, unknown>,
    },
  }))
}

export async function chat(history: ChatMessage[]): Promise<ChatResponse> {
  const tools = await toolsForModel()
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: SYSTEM_PROMPT },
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

      let content: string
      let result: unknown
      try {
        result = await callTool(call.function.name, args)
        content = JSON.stringify(result)
      } catch (err) {
        content = err instanceof Error ? err.message : String(err)
        result = { error: content }
      }

      trace.push({ name: call.function.name, args, result })
      messages.push({ role: 'tool', tool_call_id: call.id, content })
    }
  }

  return {
    reply: 'I stopped after too many tool calls. Try a smaller request.',
    toolCalls: trace,
  }
}
