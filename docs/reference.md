# Reference

## Sticky notes

`N`, then click for a 180 x 140 note or drag one to size; typing starts at once. Use them for comments, open questions and decisions.
`Enter` or a double-click edits. A note grows with its text, and arrows, groups and frames treat it like a rectangle.
The inspector offers six paper colors, which look the same in both themes; `style.stroke` is only the text color.
In files and agent tools it is `{ "type": "note", "text": "..." }`.

## Toolbar

Frame (`F`) and the laser pointer (`K`) are in the "More tools" menu after the eraser. While one of them is active, the button shows its icon.

## Updates

A new version takes over as soon as it has downloaded; the app looks for one when it loads and, at most hourly, when you return to it.
A page you have not touched reloads by itself. Otherwise a notice stays until you press Reload, which saves first.

## Saving

- Canvases are stored in the browser (IndexedDB). An edit is written 2 s after the last change, at most 15 s after the first unsaved one,
  and at once on `mod+s`, when switching canvas, or when the tab is hidden. Closing with unsaved edits asks first.
- In browsers with the File System Access API (Chrome, Edge) you can open, drop or launch files, save in place (`mod+s`),
  save as (`mod+shift+s`), open folders and reopen recent ones. Autosave to the linked file runs 3 s after a change and can be turned off
  from the command palette, for files tracked in git. Panning and zooming never write to disk.
- Elsewhere (Firefox, Safari) files are opened with a file input and saved as downloads; the canvas is shown as unlinked.
- `?c=<id>` in the address names the open canvas, so reload, back and forward work.

## Conflicts

The app remembers the linked file's modification time and size, and checks them on window focus and before writing. A canvas without
local edits reloads by itself. If both sides changed, you choose: keep yours, load the file, or save a copy. Writes from several tabs
are serialized with Web Locks and `BroadcastChannel`.

## File formats

The format is detected from the content, never from the extension.

- `.archboard.json`: readable JSON matching the document model in [`src/core/types.ts`](../src/core/types.ts).
- `.archb`: compact binary. Magic bytes `ARCH`, a version byte (`1`), then a `deflate-raw` stream with the JSON document and the
  embedded images as raw bytes.

Every file is treated as untrusted: `parseDoc` validates each element and field, drops unknown element types, caps the decompressed size
(50 MB), accepts only `data:image/(png|jpeg|webp|gif|svg+xml)` images, and renders SVG only through `<img>`/`<image>`.

The installed app registers as a handler for `.archb` and `.json`. Operating systems do not match compound extensions reliably, so
`.archboard.json` files open through `.json`.

## Opening from a URL

`?url=` takes a CORS-enabled HTTPS file URL.

- `github.com/<owner>/<repo>/blob/...` and `/raw/...` URLs are converted to `raw.githubusercontent.com`.
- The file is copied into the browser. Opening the same URL again reuses that copy if you have not edited it.
- CORS and network failures, 404s, oversized and malformed files are reported.

## Embed in a page

**Share > Embed in a page…** (also in the command palette) builds the code: paste the published file's address, choose the size,
theme, controls and background, then preview and copy it. The same dialog downloads the canvas to publish.

`?embed&url=<file>` is a read-only view of a diagram, made for an iframe in a blog post or docs page. `url` follows the rules above;
percent-encode it if the file address has an `&` of its own.

```html
<iframe src="https://07prajwal2000.github.io/archboard/?embed&url=https://github.com/<owner>/<repo>/blob/main/<file>.archboard.json"
  title="Architecture diagram" style="width:100%; aspect-ratio:16/9; border:0" loading="lazy" allowfullscreen></iframe>
```

You set the size, on the iframe. The whole diagram is fitted into it, never above 100%; 280 x 180 is about the smallest useful size.

| Parameter | Effect |
|---|---|
| `theme=light`, `theme=dark` | Fixes the theme. Without it, the reader's system theme, followed live. The app's saved theme is not used. |
| `controls=0` | Hides zoom in, zoom out and fit. The "Open in Archboard" link stays. |
| `background=0` | Transparent, so your page shows through. See below. |

With `background=0`, set `theme` to match your page, or a reader's light system theme puts dark lines on your dark page. Also add
`color-scheme:normal` to the iframe's `style`: without it, a page that declares `color-scheme: dark` gets an opaque white box, because
browsers only see through a frame whose color scheme matches.

- **Reading**: a plain wheel or one finger scrolls your page. `Ctrl`/`Cmd` + wheel or a pinch zooms, a mouse drag or two fingers pan.
  With the viewer focused, arrows pan, `+` and `-` zoom, `0` or `Shift+1` fits.
- **Nothing is kept**: the embed writes no storage, adds no history entries and installs no service worker.
- **`sandbox`**: `allow-scripts` is enough to show the diagram. "Open in Archboard" also needs `allow-popups allow-popups-to-escape-sandbox`.

## Export

PNG and JPG (1x, 2x, 3x) and SVG, of the selection or the whole canvas. Browsers cannot put JPG on the clipboard, so copying as JPG
downloads it. SQL (`CREATE TABLE`, Postgres first) and OpenAPI 3.x JSON are imported and exported. Images above 4096 px are scaled down on import.

## AI chat

Optional, in the right panel's second tab (`Mod+I`). It talks to a provider you connect: Claude, OpenAI, Gemini, OpenRouter,
or any OpenAI- or Claude-compatible endpoint (presets for DeepSeek, Groq, Ollama and LM Studio). Requests go straight from your
browser to that provider and to the [MCP servers](#mcp-servers) you add; nothing is sent until you connect one.

- **Keys** are stored unencrypted in this browser (IndexedDB), apart from canvases. They never enter a canvas file, export, link or chat record.
- **Context window** is set per connector (default 256000 tokens). The line under the model shows how much the last request filled; near the limit the oldest turns are left out of requests, and stay in the chat.
- **What is sent**: to the provider, your messages, a short summary of the canvas with each one, and whatever the model reads with its tools, MCP results included. To an MCP server, what the model puts in a call to its tools.
- **Editing**: in **Ask** mode every change waits for your approval; **Auto** applies them. "Undo changes" takes back the last turn
  while nothing else has been edited. The mode is kept with each canvas's chat, and a new canvas or newly opened file starts in Ask.
- **Chats** are kept per canvas in this browser, not in the file, and are deleted with the canvas. A canvas can have several: the panel's top row names the open one and has the history list, new chat and settings. The model and Ask/Auto sit under the message box.
- **Recipes** are the markdown files in [`src/ai/recipes`](../src/ai/recipes), loaded on demand or picked by typing `/`.
- **Local models**: only `http://localhost` and `http://127.0.0.1` can be reached without HTTPS. Ollama has to allow this site:
  start it with `OLLAMA_ORIGINS` set to the site's origin.
- The panel is downloaded when first opened and is not part of the offline cache.

### MCP servers

Remote [Model Context Protocol](https://modelcontextprotocol.io) servers give the model tools such as web search, page fetch and docs, so
it can look up what it does not know, such as current prices. Add them in AI settings; there are presets for Exa, Jina, Firecrawl,
Context7 and Microsoft Learn, and some need a token from their owner.

- **CORS**: Archboard has no server, so your browser calls the MCP server itself. The server must accept requests from the site's origin.
  If it refuses, it will not work here, and only the server's owner can change that. **Test** in the form tells you whether it connects.
- **Local search**: `docker-compose.yml` runs a DuckDuckGo search and page-fetch server, without a key, for this computer only. Start it with
  `docker compose up -d`, then add `http://localhost:3000/mcp` as **Other server**. On your own domain, add its origin to `DDG_ALLOWED_ORIGINS`.
- **What works**: Streamable HTTP over `https`, or `http` on `localhost`, with no authentication, a bearer token, Basic or custom headers.
  Not command (stdio) servers, OAuth sign-in or the older SSE transport. Only tools are used. Images and other binary results are left out,
  and long text is cut.
- **Per chat**: the wrench beside the model picker switches servers and single tools off. Everything else is on, new servers included.
- **Approval**: in **Ask** mode a tool the server marks as read-only runs by itself; any other shows its server, tool and full input first.
  **Auto** runs all. "Undo changes" is about the canvas and takes back nothing an external tool did.
- **Privacy**: the model chooses what to send, which can include details of the canvas, and a server's results can try to steer the model.
  Add only servers you trust. Credentials are stored unencrypted in this browser, and never enter a canvas file, export or chat record.

## Cloud icons

The official, unmodified AWS, Azure and Google Cloud SVG packs are in `public/clouds/`, loaded on demand and cached for offline use.
An inserted icon is embedded in the document, so exports and files work on their own. Sources and terms: see
[`public/clouds/NOTICE.md`](../public/clouds/NOTICE.md). Regenerate with `bun run icons`.
