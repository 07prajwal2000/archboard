# Archboard

A frontend-only system design canvas for software engineers. Static site on GitHub Pages, installable PWA.
Covers architecture diagrams, DB schemas, REST APIs, frontend wireframes, and AI agent / RAG / harness design.

## Feel
Professional, quiet, precise. Crisp geometry, never hand-drawn. Dense but legible, like a good IDE. Mouse and
keyboard behavior matches what Excalidraw users expect. Everything is reachable by keyboard. No gradients,
glows (the laser pointer is the one exception), emoji, or decorative animation. Colors come only from the tokens in `src/styles.css`; support both themes.

## Layout
- `src/core`: document types, store with undo, commands, contracts between modules. Read all of it first.
- `src/canvas`: infinite canvas, rendering, gestures, arrows, SVG output.
- `src/shapes`: structured elements, component catalog, icons, templates.
- `src/ui`: app shell, panels, command palette, shortcuts.
- `src/io`: storage, file formats, URL loading, export, PWA, agent tools.

Modules import each other only through `index`. Change content only through `core/store` `change` or
`core/commands`; wrap drags and slider moves in `beginGesture`/`commitGesture`.
Use bun as the package manager and runtime (`bun install`, `bun run <script>`, `bun x --bun <tool>`).

## Code
Least code that fully works. Use the platform before a dependency. No speculative abstractions. Comments say why.
Non-trivial logic gets one small vitest file beside it. SVG `Render` output must not use `foreignObject`
(it breaks PNG export).
