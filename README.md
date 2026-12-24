# Archboard

A system design canvas for software engineers: architecture, database schemas, REST APIs, wireframes and AI agent systems, in your browser, with your files.

**[Open the app](https://07prajwal2000.github.io/archboard/)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
  <img src="docs/images/hero-light.png" alt="Archboard editing a production AI coding-agent platform on AWS: code retrieval, a control plane with queue, orchestrator, permission gate and model router, sandbox workers, and database tables">
</picture>

The diagram above is [`examples/coding-agent-platform.archboard.json`](examples/coding-agent-platform.archboard.json). [See all of it](docs/images/diagram.png).

## What you can design

**Architecture**, with built-in components and the official AWS, Azure and Google Cloud icons. Networks too: VPCs, public and
private subnets, NAT and internet gateways.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/cloud-icons-dark.png">
  <img src="docs/images/cloud-icons-light.png" alt="Library panel listing AWS compute icons"  width="260">
</picture>

**Database schemas**, as real tables with keys and row-to-row relations. SQL goes in and out.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/db-schema-dark.png">
  <img src="docs/images/db-schema-light.png" alt="E-commerce schema with users, orders, order items, products and payments">
</picture>

**REST APIs**, as blocks of endpoints. OpenAPI 3.x goes in and out.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/rest-api-dark.png">
  <img src="docs/images/rest-api-light.png" alt="API block listing the endpoints of a shop API"  width="520">
</picture>

**Mermaid diagrams**, written as code and drawn on the canvas. Insert one from the toolbar's `⋯` menu or the command palette, then
edit the source on the left with a live preview on the right. Double-click the diagram, or use **Edit source** in the side panel, to
change it later. It follows the light and dark theme, takes the panel's stroke and fill colors, and exports with the rest of the canvas.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/mermaid-dark.png">
  <img src="docs/images/mermaid-light.png" alt="Mermaid editor: the source of a login sequence diagram on the left, the drawn diagram on the right">
</picture>

To try it, paste this into the editor:

```text
sequenceDiagram
  autonumber
  participant C as Web client
  participant A as API
  participant R as Redis
  participant D as Postgres

  C->>A: POST /login
  A->>R: check rate limit
  alt over the limit
    A-->>C: 429 Too Many Requests
  else allowed
    A->>D: find user by email
    D-->>A: password hash
    A-->>C: 200 access token
  end
```

A Mermaid diagram is one picture: arrows cannot attach to the shapes inside it. Use components or tables where you need that.

**Also** frontend wireframes, AI agent, RAG and harness designs, and sticky notes for open questions and decisions. Templates give you a starting point, and there are more
examples: [e-commerce schema and API](examples/ecommerce-schema-api.archboard.json), [RAG pipeline](examples/rag-pipeline.archboard.json).

## Discuss it with an AI

The AI chat is optional and uses your own model: Claude, OpenAI, Gemini, OpenRouter, any OpenAI- or Claude-compatible API, or a local
model through Ollama or LM Studio.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/ai-chat-dark.png">
  <img src="docs/images/ai-chat-light.png" alt="AI chat beside a URL shortener diagram it drew, naming the biggest weakness of the design">
</picture>

- **Draw, question or critique** a whole design, or select objects and right-click, **Add to AI chat**.
- **Mermaid on request.** Ask for a Mermaid diagram and it writes and draws one; otherwise it builds with components and arrows.
- **You approve every change** before it touches the canvas, unless you switch to **Auto**.
- **Recipes** for common work: design review, interview practice, capacity, failure modes, schemas, APIs, networks and more. Type `/` to pick one.
- **Look things up** by adding remote [MCP](https://modelcontextprotocol.io) servers (web search, page fetch, docs), so it can check current
  prices and limits. The server has to accept requests from a browser (CORS). For free local search and page reading without a key, run
  `docker compose up -d` in this repository and add `http://localhost:3000/mcp`.
- **Private.** Requests go straight from your browser to the provider you connect, and to any MCP servers you add. Keys and credentials stay
  in this browser, unencrypted, and never enter a canvas file, export or link.

To start, press `Ctrl+I` (`Cmd+I` on macOS), choose a provider, paste a key and add a model. Prompt caching is on by default where the provider supports it.
Details: [docs/reference.md](docs/reference.md#ai-chat).

## Why it is different

- **Local first.** No account, no server. It installs as an app and works offline (the AI chat needs a network or a local model).
- **Real files.** In Chrome and Edge, open a file or a folder and save back to disk, so diagrams live in your repository.
- **SQL and OpenAPI both ways.** Import what you have, export what you drew.
- **Structured blocks, not just boxes.** Tables have columns, APIs have endpoints, components have fields, arrows attach to rows.
- **Scriptable by agents.** The same operations you use are exposed as tools.

## Quick start

1. [Open the app](https://07prajwal2000.github.io/archboard/) and pick a template, or start an empty canvas.
2. Press `/` to insert a component, `A` to draw an arrow between two of them.
3. `Ctrl+S` (`Cmd+S` on macOS) saves to a file. Right-click to copy or export as PNG, JPG or SVG.

## Shortcuts

`Mod` is `Ctrl`, or `Cmd` on macOS. Press `?` in the app for the full list.

| Keys | Action | Keys | Action |
|---|---|---|---|
| `V` / `H` | Select / hand | `Mod+K` | Command palette |
| `R` `D` `O` `N` | Rectangle, diamond, ellipse, sticky note | `/` | Insert component or template |
| `A` / `L` | Arrow / line | `Mod+Z` / `Mod+D` | Undo / duplicate |
| `P` / `T` / `F` | Draw / text / frame | `Mod+G` | Group |
| `E` / `K` | Eraser / laser pointer | `Shift+1` | Zoom to fit |
| `Mod+O` / `Mod+S` | Open / save file | `Mod+B` / `Mod+I` | Toggle library / AI chat |

## Open a diagram from a repository

Point `?url=` at a diagram file, for example the one above:

```text
https://07prajwal2000.github.io/archboard/?url=https://github.com/07prajwal2000/archboard/blob/main/examples/coding-agent-platform.archboard.json
```

It works for any CORS-enabled HTTPS URL; GitHub `blob` links are converted for you.

To show a diagram read-only in a blog post, use `?embed&url=...` as the `src` of an iframe and give the iframe any size you like:
see [Embed in a page](docs/reference.md#embed-in-a-page).

## Agent tools

For agents outside the app: tools to read and edit the canvas (add, connect, lay out, undo, Mermaid, SQL and OpenAPI, cloud icons) are available on `window.archboard`:

```js
const { ids: [api] } = archboard.call('insert_catalog_item', { id: 'compute.service', x: 0, y: 0 })
const { ids: [db] } = archboard.call('insert_catalog_item', { id: 'data.postgres', x: 320, y: 0 })
archboard.call('connect', { fromId: api, toId: db, text: 'SQL' })
```

`archboard.tools` lists them with their input schemas. Where the browser offers WebMCP they are also registered there; WebMCP is experimental.

## Development

```sh
bun install
bun run dev
bun run typecheck
bun run test
bun run build
```

How saving, files, URLs, updates and the AI chat work: [docs/reference.md](docs/reference.md).

## Cloud icon notice

AWS, Microsoft Azure and Google Cloud icons and trademarks belong to their owners. Archboard is not affiliated with, sponsored by or
endorsed by any of them. See [public/clouds/NOTICE.md](public/clouds/NOTICE.md).

## License

[MIT](LICENSE). The cloud provider icons are not covered by it; their owners' terms apply.
