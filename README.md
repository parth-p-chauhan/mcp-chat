# MCP Todo — a small three-system prototype

A deliberately small project for seeing how a UI, an HTTP API, and an MCP server
interact. There is no database, no auth, and no build step for the servers — just
the three hops that matter.

```
Browser (React :5173)
   │  fetch /api/*
   ▼
Hono bridge (:3000)          holds the MCP client + the LLM tool loop
   │  JSON-RPC over Streamable HTTP
   ▼
MCP server (:3001)           exposes tools + owns the task store
```

The assistant and the UI buttons both reach the same task store through the same
MCP tools. One store, two very different clients.

## Run it

```bash
cp .env.example .env      # add an API key (or point at Ollama)
pnpm install
pnpm dev
```

Requires Node 20+ and pnpm 12+ (the repo pins `pnpm@12.26.0` via `packageManager`).

Then open <http://localhost:5173>.

- `:3001` — MCP server (`POST /mcp`, `GET /health`)
- `:3000` — Hono bridge (`/api/tasks`, `/api/chat`, `/api/tools`)
- `:5173` — Vite + React UI

You can run pieces separately with `pnpm dev:mcp`, `pnpm dev:api`,
`pnpm dev:web`.

### Using a local model

Ollama exposes an OpenAI-compatible endpoint, so no code changes are needed:

```
LLM_BASE_URL=http://localhost:11434/v1
LLM_API_KEY=ollama
LLM_MODEL=llama3.1
```

Any provider with an OpenAI-compatible API works the same way.

## What to try

1. Add a task with the button, then ask the assistant "what's on my list?"
2. Ask it to "add a task to buy milk" and watch the tool chip appear.
3. Ask it to "mark t1 as done". It will use `complete_task`.
4. Poke the MCP server directly with the Inspector (below).
5. Stop the MCP server while the UI is open — the errors show you which hop broke.

## The interesting part: one request

A chat turn crosses all three systems:

1. `POST /api/chat` from React
2. Hono pulls the tool list from the MCP server (`tools/list`, cached per call)
3. Hono asks the model, passing those schemas as OpenAI `tools`
4. Model answers with `tool_calls: add_task("Buy milk")`
5. Hono calls the MCP server (`tools/call`)
6. MCP server mutates its store and returns text
7. Hono sends the tool result back to the model
8. Model writes the final sentence
9. React refetches `/api/tasks` and the new item is there

Tool schemas are discovered from the MCP server at runtime. Add a tool in
`apps/mcp-server/src/tools.ts` and the model can use it immediately — there is no
second place to register it.

## Where things live

| Path | Role |
| --- | --- |
| `apps/mcp-server/src/tools.ts` | The three tools + their JSON schemas |
| `apps/mcp-server/src/store.ts` | In-memory tasks (resets on restart) |
| `apps/mcp-server/src/index.ts` | HTTP host, stateless Streamable HTTP transport |
| `apps/api/src/mcp.ts` | Single MCP client + the `callTool` funnel |
| `apps/api/src/llm.ts` | OpenAI client and the tool-call loop |
| `apps/api/src/index.ts` | Hono routes |
| `apps/web/src/App.tsx` | Shared state: tasks + chat messages |

## Inspecting the MCP server by hand

The official Inspector is the fastest way to see the protocol without the UI:

```bash
pnpm dlx @modelcontextprotocol/inspector
```

Point it at `http://localhost:3001/mcp` (transport: Streamable HTTP), then list
and call tools manually. Those are the exact requests Hono makes.

Or use curl:

```bash
curl -s http://localhost:3001/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_tasks","arguments":{}}}'
```

## Deliberately out of scope

Persistence, auth, streaming tokens, multi-tenant MCP sessions, retries. Each is
an easy addition once the three-hop flow is clear.
