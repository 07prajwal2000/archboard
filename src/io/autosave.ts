/** The rhythm of a save: `wait` after the last change, at most `maxWait` after the first unsaved one. */
export interface Saver {
  touch: () => void
  /** Arms the timer again once whatever blocked it is over. */
  kick: () => void
  cancel: () => void
}

export function createSaver(wait: number, run: () => void, blocked: () => boolean, maxWait = 15_000): Saver {
  let first = 0
  let last = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const left = () => Math.min(last + wait, first + maxWait) - Date.now()

  // One timer runs per burst and looks again when it fires: changes only move numbers, so a drag costs nothing.
  const tick = () => {
    timer = undefined
    if (left() > 0) timer = setTimeout(tick, left())
    else if (!blocked()) {
      first = 0
      run()
    }
  }

  const kick = () => {
    if (first && timer === undefined && !blocked()) timer = setTimeout(tick, Math.max(0, left()))
  }

  return {
    touch() {
      last = Date.now()
      first ||= last
      kick()
    },
    kick,
    cancel() {
      clearTimeout(timer)
      timer = undefined
      first = 0
    },
  }
}
