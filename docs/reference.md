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

## Export

PNG and JPG (1x, 2x, 3x) and SVG, of the selection or the whole canvas. Browsers cannot put JPG on the clipboard, so copying as JPG
downloads it. SQL (`CREATE TABLE`, Postgres first) and OpenAPI 3.x JSON are imported and exported. Images above 4096 px are scaled down on import.

## Cloud icons

The official, unmodified AWS, Azure and Google Cloud SVG packs are in `public/clouds/`, loaded on demand and cached for offline use.
An inserted icon is embedded in the document, so exports and files work on their own. Sources and terms: see
[`public/clouds/NOTICE.md`](../public/clouds/NOTICE.md). Regenerate with `bun run icons`.
