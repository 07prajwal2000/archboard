/**
 * Redraws the pictures of the home page from the showcase in `examples/` and the real templates: `public/home/*.svg` and `public/og.png`.
 * Run it after changing one of them or the look of the canvas:
 *   bun run dev
 *   CHROME=/path/to/chrome node src/home/images.mjs http://localhost:5173/
 */
import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const url = process.argv[2] ?? 'http://localhost:5173/'
const pub = new URL('../../public/', import.meta.url)
const showcase = JSON.parse(await readFile(new URL('../../examples/coding-agent-platform.archboard.json', import.meta.url), 'utf8'))
const ids = ['coding-agent-platform', 'agent-harness', 'url-shortener', 'ecommerce-schema', 'crud-rest-api', 'basic-rag', 'login-wireframe']

const profile = await mkdtemp(join(tmpdir(), 'archboard-images-'))
const port = 9300 + Math.floor(Math.random() * 500)
const chrome = spawn(process.env.CHROME ?? 'google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

try {
  let page
  for (let i = 0; i < 50 && !page; i++) {
    await sleep(200)
    page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null)
  }
  if (!page) throw new Error('Chrome did not start. Set CHROME to its path.')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))
  const waiting = new Map()
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data)
    waiting.get(d.id)?.(d.result ?? d)
    waiting.delete(d.id)
  }
  let n = 0
  const send = (method, params = {}) => new Promise((r) => {
    waiting.set(++n, r)
    ws.send(JSON.stringify({ id: n, method, params }))
  })
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }

  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false })
  await send('Page.navigate', { url })
  await sleep(2500)
  // The page's own modules, so this is exactly what the app would export.
  await run(`(async () => {
    const [{ insertAt }, { emptyDoc, loadDoc, useStore }, { toSvg }, { templates }] = await Promise.all(
      ['/src/core/commands.ts', '/src/core/store.ts', '/src/canvas/index.tsx', '/src/shapes/index.tsx'].map((m) => import(m)))
    await document.fonts.ready
    window.draw = (id, theme) => {
      if (id === 'coding-agent-platform') loadDoc(${JSON.stringify(showcase)})
      else {
        loadDoc(emptyDoc())
        insertAt(templates.find((t) => t.id === id).create(), { x: 0, y: 0 })
      }
      // Hundredths of a pixel are invisible and half the file.
      return toSvg(useStore.getState().doc.elements, { background: false, theme, padding: 4 }).replace(/\\d+\\.\\d{3,}/g, (d) => String(+(+d).toFixed(2)))
    }
  })()`)

  const sizes = {}
  for (const id of ids) {
    for (const theme of ['light', 'dark']) {
      const svg = await run(`draw(${JSON.stringify(id)}, '${theme}')`)
      const [, w, h] = /width="(\d+)" height="(\d+)"/.exec(svg)
      sizes[id] = [+w, +h]
      await writeFile(new URL(`home/${id}-${theme}.svg`, pub), svg)
    }
  }
  await writeFile(new URL('sizes.json', import.meta.url), JSON.stringify(sizes, null, 2) + '\n')

  await run(`(async () => {
    const svg = draw('coding-agent-platform', 'dark')
    document.body.innerHTML = \`<div style="position:fixed;inset:0;background:#121316 radial-gradient(#2a2c32 1px,transparent 1.2px) 0 0/20px 20px;color:#eceef2;font-family:Inter,system-ui,sans-serif">
      <div style="position:absolute;left:56px;top:52px;display:flex;align-items:center;gap:16px;font-size:30px;font-weight:600"><img src="./icon.svg" width="48" height="48">Archboard</div>
      <div style="position:absolute;left:56px;top:122px;font-size:44px;font-weight:600;letter-spacing:-1px">System design canvas for software engineers</div>
      <div id="d" style="position:absolute;left:24px;top:206px"></div></div>\`
    document.getElementById('d').innerHTML = svg.replace(/width="\\d+" height="\\d+"/, 'width="1500"')
    await Promise.all([...document.images].map((i) => i.decode()))
  })()`)
  const shot = await send('Page.captureScreenshot', { format: 'png' })
  await writeFile(new URL('og.png', pub), Buffer.from(shot.data, 'base64'))
  console.log(sizes)
} finally {
  chrome.kill()
  await sleep(500)
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}
