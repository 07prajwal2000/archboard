import { useEffect, useState, type ComponentType } from 'react'
import { flushSave } from '../io'
import { updateReady } from '../update'

let Loaded: ComponentType | null = null

/** Loads the panel on first use, with a skeleton, and says so when that fails. */
export function AiSlot() {
  const [, setReady] = useState(!!Loaded)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (Loaded) return
    let alive = true
    import('./panel/Panel').then(
      (m) => {
        Loaded = m.Panel
        if (alive) setReady(true)
      },
      () => {
        if (alive) setFailed(true)
      },
    )
    return () => {
      alive = false
    }
  }, [attempt])

  if (Loaded) return <Loaded />
  if (failed) {
    const button = 'h-6 px-2 rounded border border-line text-ink hover:bg-raised'
    return (
      <div role="alert" className="p-3 text-[12px] space-y-2">
        <p>{updateReady ? 'A new version of Archboard is out. Reload to use the AI chat.' : 'The AI chat could not load. It needs a network connection.'}</p>
        <div className="flex gap-2">
          <button type="button" className={button} onClick={() => { setFailed(false); setAttempt(attempt + 1) }}>Retry</button>
          {/* A second failure may be the browser remembering the first, which only a reload forgets. */}
          {(updateReady || attempt > 0) && (
            <button type="button" className={button} onClick={() => void flushSave().then(() => location.reload())}>Reload</button>
          )}
        </div>
      </div>
    )
  }
  return (
    <div role="status" aria-label="Loading AI chat" className="p-3 space-y-2">
      {['w-2/3', 'w-full', 'w-5/6', 'w-1/2'].map((w) => (
        <div key={w} className={`h-3 rounded bg-raised ${w}`} />
      ))}
    </div>
  )
}
