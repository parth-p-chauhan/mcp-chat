# MCP Todo — a small three-system prototype

A deliberately small project for seeing how a UI, an HTTP API, and an MCP server
interact. There is no database, no auth, and no build step for the servers — just
the four hops that matter.

```
Browser (React :5173)
   │  fetch /api/*                         (bridge routes)
   │  postMessage to sandbox :3000         (MCP App iframe)
   ▼
Hono bridge (:3000)          holds the MCP client + the LLM tool loop
   │  JSON-RPC over Streamable HTTP
   ▼
MCP server (:3001)           exposes tools, a task store, and a ui:// view
```

The assistant and the UI buttons both reach the same task store through the same
MCP tools. One store, two very different clients.

The chat also renders a real **MCP App** using
[`@mcp-ui/client`](https://mcpui.dev/): `list_tasks` points at a `ui://` HTML
resource, and `AppRenderer` loads it into a sandboxed iframe. The inline
checkboxes call MCP tools directly, without an LLM turn.

## Branch note: mcp-ui vs hand-rolled

- `main` — the plain prototype, no MCP Apps.
- `feat/mcp-apps` — MCP Apps implemented directly with the
  `@modelcontextprotocol/ext-apps` `AppBridge` and a hand-written sandbox host.
- `feat/mcp-ui` (this branch) — the same app, but the host side uses
  `@mcp-ui/client`'s `AppRenderer` and the server builds the resource with
  `@mcp-ui/server`'s `createUIResource`.

The useful comparison is in `apps/web/src/components/McpAppFrame.tsx`: on
`feat/mcp-apps` it owns the AppBridge handshake, sandbox readiness, message
routing, and iframe sizing; here `AppRenderer` owns all of that and the component
only supplies the fetched HTML plus the MCP proxy callbacks.

## Run it

```bash
cp .env.example .env      # add an API key (or point at Ollama)
pnpm install
pnpm dev
```

Requires Node 20+ and pnpm 12+ (the repo pins `pnpm@12.26.0` via `packageManager`).

Then open <http://localhost:5173>.

- `:3001` — MCP server (`POST /mcp`, `GET /health`)
- `:3000` — Hono bridge (`/api/*`), plus the MCP App sandbox (`/sandbox.html`)
- `:5173` — Vite + React UI

You can run pieces separately with `pnpm dev:mcp`, `pnpm dev:api`, `pnpm dev:web`,
and `pnpm dev:ui` (the Vite watcher for the MCP App view).

`pnpm dev` builds the view bundle once before starting the watchers. `pnpm build`
does the same for production builds.

### Using a local model

Ollama exposes an OpenAI-compatible endpoint, so no code changes are needed:

```
LLM_BASE_URL=http://localhost:11434/v1
LLM_API_KEY=ollama
LLM_MODEL=llama3.1
```

Any provider with an OpenAI-compatible API works the same way.

### Optional settings

| Variable | Default | Purpose |
| --- | --- | --- |
| `WEB_ORIGIN` | `http://localhost:5173,http://127.0.0.1:5173` | Origins allowed to frame the sandbox (`frame-ancestors`) |
| `VITE_SANDBOX_URL` | `http://localhost:3000/sandbox.html` | Where the React host loads the sandbox proxy from |

The host and the sandbox **must** stay on different origins. Do not serve
`/sandbox.html` from the Vite origin.

## What to try

1. Add a task with the button, then ask the assistant "what's on my list?"
   An MCP App renders the list inline in the chat.
2. Tick a checkbox inside the inline app. It calls `complete_task` (or the
   app-only `reopen_task`) directly and both lists update — no LLM round trip.
3. Type into "Ask the assistant…" inside the app. It sends `ui/message` into the
   chat and the normal assistant flow takes over.
4. Ask the assistant to "add a task to buy milk". It calls `add_task`, then
   `list_tasks`, so the inline view reflects the new task.
5. Poke the MCP server directly with the Inspector (below).
6. Stop the MCP server while the UI is open — the errors show you which hop broke.

## The interesting part: one request

A chat turn crosses all three systems:

1. `POST /api/chat` from React
2. Hono pulls the tool list from the MCP server (`tools/list`, cached per call)
3. Hono asks the model, passing those schemas as OpenAI `tools`
4. Model answers with `tool_calls: add_task("Buy milk")`
5. Hono calls the MCP server (`tools/call`)
6. MCP server mutates its store and returns text **and** `structuredContent`
7. Hono sends the tool result back to the model
8. Model writes the final sentence
9. React refetches `/api/tasks`, and renders an MCP App frame for any tool call
   that carries `_meta.ui.resourceUri`

Tool schemas are discovered from the MCP server at runtime. Add a tool in
`apps/mcp-server/src/tools.ts` and the model can use it immediately — there is no
second place to register it.

## How the MCP App works

MCP Apps (SEP-1865, extension id `io.modelcontextprotocol/ui`) let a tool ship an
interactive HTML view:

1. `list_tasks` declares `_meta.ui.resourceUri: "ui://todo/list.html"`.
2. Hono reads that URI from `tools/list` and puts it on the chat trace.
3. React fetches the bundle through `GET /api/mcp/ui-resource`.
4. `<AppRenderer>` (from `@mcp-ui/client`) loads the bundle into the sandbox
   proxy at `:3000` — a different origin from the chat — and performs the
   `ui/initialize` handshake, tool-input, and tool-result messages.
5. The view renders `structuredContent.tasks`. When the user clicks a checkbox,
   it calls `app.callServerTool(...)`. `AppRenderer` routes that to our
   `onCallTool` handler, the handler proxies to Hono, Hono calls the MCP server,
   and the result comes back to the view.
6. On the server, `@mcp-ui/server`'s `createUIResource` builds the resource
   payload (including the MCP Apps MIME type) from the built single-file HTML.

Security is enforced on both sides:

- **Origin isolation:** host `:5173` → sandbox proxy `:3000` → view iframe.
  The view cannot touch the host DOM.
- **CSP:** `_meta.ui.csp` is turned into a response header by Hono and passed to
  `AppRenderer` via its `sandbox` config. With no declared domains the policy is
  deny-all for network access; inline scripts and styles are allowed because MCP
  App bundles are self-contained.
- **App-only tools:** `reopen_task` has `visibility: ["app"]`, so a host can keep
  it out of the model's tool list while still letting the view call it.
- **Graceful fallback:** every tool still returns `content` text, so a host
  without MCP Apps support gets a normal text result.

Chrome will warn that the sandbox iframe has both `allow-scripts` and
`allow-same-origin`. That is expected for the cross-origin proxy: the view needs
a real origin to load its bundle, and it is isolated from the host by the port /
origin boundary.

## Where things live

| Path | Role |
| --- | --- |
| `apps/mcp-server/src/tools.ts` | Tools, `_meta.ui` links, app-only tools |
| `apps/mcp-server/src/store.ts` | In-memory tasks (resets on restart) |
| `apps/mcp-server/src/ui.ts` | Builds `ui://todo/list.html` with `createUIResource` |
| `apps/mcp-server/ui/` | Source for the MCP App view (Vite + single-file bundle) |
| `apps/mcp-server/src/index.ts` | HTTP host, stateless Streamable HTTP transport |
| `apps/api/src/mcp.ts` | MCP client, raw tool/resource calls, UI metadata helper |
| `apps/api/src/llm.ts` | OpenAI client and the tool-call loop |
| `apps/api/src/index.ts` | Hono routes, including the MCP proxy endpoints |
| `apps/api/src/sandbox.ts` | Sandbox CSP builder and static assets |
| `apps/api/src/sandbox/` | Double-iframe proxy page and relay script |
| `apps/web/src/components/McpAppFrame.tsx` | Thin wrapper around `@mcp-ui/client`'s `AppRenderer` |
| `apps/web/src/App.tsx` | Shared state: tasks + chat messages |

## Inspecting the MCP server by hand

The official Inspector is the fastest way to see the protocol without the UI:

```bash
pnpm dlx @modelcontextprotocol/inspector
```

Point it at `http://localhost:3001/mcp` (transport: Streamable HTTP), then list
and call tools manually. You can also read `ui://todo/list.html` under Resources
to see the HTML the host receives.

Or use curl:

```bash
curl -s http://localhost:3001/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_tasks","arguments":{}}}'
```

## Deliberately out of scope

Persistence, auth, streaming tokens, multi-tenant MCP sessions, retries, and
fullscreen / picture-in-picture display modes. Each is an easy addition once the
four-hop flow is clear.
