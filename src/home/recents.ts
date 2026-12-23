/** Reads the canvases stored in this browser. Part of the first load, so it must not import the editor. */
import type { DocMeta } from '../io'
import { lastOpenedId, listRecent } from '../io/meta'

export interface Recents {
  list: DocMeta[]
  /** Opened last, which is not always edited last. */
  last?: DocMeta
  failed?: boolean
}

export async function readRecents(patience = 2000): Promise<Recents> {
  try {
    const [list, id] = await Promise.race([
      Promise.all([listRecent(), lastOpenedId()]),
      // Storage can hang, for example while another tab upgrades it. Home is not worth waiting for that.
      new Promise<never>((_, no) => setTimeout(no, patience, new Error('timeout'))),
    ])
    return { list, last: list.find((m) => m.id === id) ?? list[0] }
  } catch {
    return { list: [], failed: true }
  }
}

const UNITS = [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3600], ['minute', 60]] as const
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
/** "3 minutes ago", "yesterday". */
export function ago(time: number, now = Date.now()): string {
  const s = Math.round((time - now) / 1000)
  for (const [unit, size] of UNITS) if (Math.abs(s) >= size) return relative.format(Math.trunc(s / size), unit)
  return 'just now'
}
