/** A new service worker takes over at once, and with it the lazy chunks of this page disappear: it has to reload. */
import { createRoot } from 'react-dom/client'
import { Notice } from './Notice'

interface Editor {
  save: () => Promise<void>
  hasUnsavedWork: () => boolean
  saveFailure: () => string | null
}
/** The editor's module, or null on Home. */
type Loaded = () => Promise<Editor> | null

const HOUR = 3_600_000
const RELOADED = 'archboard-update-reload'

export let updateReady = false

export function watchUpdates(editor: Loaded, show: (reload: () => Promise<string | null>) => void = showNotice) {
  const sw = navigator.serviceWorker
  if (!sw) return
  // A first visit is claimed by its own worker, which is no update.
  let controlled = !!sw.controller
  sw.addEventListener('controllerchange', () => {
    if (!controlled) {
      controlled = true
      return
    }
    void takeover(editor, show)
  })

  let checked = 0
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - checked < HOUR) return
    checked = Date.now()
    // Offline it rejects; the next return tries again.
    void sw.getRegistration().then((r) => r?.update()).catch(() => {})
  })
}

async function takeover(editor: Loaded, show: (reload: () => Promise<string | null>) => void) {
  if (updateReady) return
  updateReady = true
  // An editor that never finished loading has nothing to save.
  const loaded = () => Promise.resolve(editor()).catch(() => null)
  /** Saves, then reloads. Returns why it did not. */
  const reload = async () => {
    const app = await loaded()
    await app?.save()
    const failure = app?.saveFailure() ?? null
    if (!failure) location.reload()
    return failure
  }
  const app = await loaded()
  // Once a minute at most: a server that keeps changing its worker must not loop the page.
  const untouched = navigator.userActivation?.hasBeenActive === false && !app?.hasUnsavedWork()
  if (untouched && Date.now() - Number(sessionStorage.getItem(RELOADED)) > 60_000) {
    sessionStorage.setItem(RELOADED, String(Date.now()))
    if (!(await reload())) return
  }
  show(reload)
}

function showNotice(reload: () => Promise<string | null>) {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const render = (failure: string | null) =>
    root.render(
      <Notice
        role="alert"
        danger={!!failure}
        className="fixed bottom-14 left-1/2 z-50 -translate-x-1/2 w-max max-w-[calc(100%-20px)]"
        // Enter and Space press the button; the canvas shortcuts must not take them.
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') e.stopPropagation()
        }}
      >
        <span className="min-w-0">{failure ? `Not reloaded. ${failure}` : 'A new version is ready.'}</span>
        <button
          type="button"
          onClick={() => void reload().then(render)}
          className="h-6 shrink-0 rounded border border-line px-2 font-medium hover:bg-raised"
        >
          Reload
        </button>
      </Notice>,
    )
  render(null)
}
