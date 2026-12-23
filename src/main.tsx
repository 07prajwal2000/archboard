/**
 * Decides between Home and the editor from the address alone: `?c=`, `?url=`, `?new` and `?template=` open the
 * editor, anything else is Home. Only one of the two is loaded. `?embed` wins over all of them: it is the read-only
 * viewer for an iframe in another page, which leaves nothing behind.
 */
import { createRoot } from 'react-dom/client'
import type { Handle, Start } from './home/open'
import { readRecents } from './home/recents'
import { watchUpdates } from './update'

const root = createRoot(document.getElementById('root')!)
const query = () => new URLSearchParams(location.search)
const wantsEditor = () => ['c', 'url', 'new', 'template'].some((k) => query().has(k))
const embed = query().has('embed')

const load = () => import('./home/open')
let inEditor = false
const open = async (start?: Start) => {
  inEditor = true
  await (await load()).openEditor(root, start)
}

// Before anything is awaited, so that a new version taking over is never missed. Home has nothing to save.
// Not in an embed: the worker would download the whole app for every reader of a blog, and a sandboxed frame
// throws on the mere mention of it.
if (!embed) {
  // Here rather than in index.html, so that it can be left out. The dev server has no worker.
  if (import.meta.env.PROD && 'serviceWorker' in navigator)
    addEventListener('load', () => void navigator.serviceWorker.register('./sw.js', { scope: './' }))
  watchUpdates(() => (inEditor ? load() : null))
}

// Both live in one page load, so the back button only changes the address. The other side then starts clean.
addEventListener('popstate', async () => {
  if (wantsEditor() === inEditor) return
  if (inEditor) await (await load()).save()
  location.reload()
})

if (embed) {
  const { showEmbed } = await import('./embed')
  showEmbed(root)
} else if (wantsEditor()) {
  const template = query().get('template'), start = template ? { template } : query().has('new') ? 'new' : undefined
  // A bare address behind the new canvas, so that Back leads to Home and not to yet another new canvas.
  if (start) history.replaceState(null, '', location.pathname)
  void open(start)
} else {
  // The installed app starts at the bare address too when a file is opened with it. The browser holds the file until we ask.
  const { launchQueue } = window as { launchQueue?: { setConsumer: (f: (p: { files?: Handle[] }) => void) => void } }
  launchQueue?.setConsumer(({ files }) => {
    if (files?.[0] && !inEditor) void open({ file: files[0] })
  })
  const [{ Home }, recents] = await Promise.all([import('./home/Home'), readRecents()])
  if (!inEditor) root.render(<Home recents={recents} open={open} preload={load} />)
}
