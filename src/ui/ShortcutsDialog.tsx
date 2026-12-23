import { useMemo } from 'react'
import { X } from 'lucide-react'
import type { Action } from '../core/contracts'
import { getAllActions, useUiStore } from './actions'
import { Dialog } from './Dialog'
import { formatKey } from './keys'

const GROUP_ORDER: Action['group'][] = ['Tools', 'Insert', 'Edit', 'Arrange', 'View', 'File']

export function ShortcutsDialog() {
  const open = useUiStore((s) => s.shortcutsOpen)
  const close = () => useUiStore.setState({ shortcutsOpen: false })

  const grouped = useMemo(() => {
    if (!open) return []
    const seen = new Set<string>()
    const map = new Map<Action['group'], Action[]>()
    for (const action of getAllActions()) {
      if (!action.keys?.length) continue
      const dedupeKey = `${action.group}:${action.keys.join(',')}`
      if (seen.has(dedupeKey)) continue
      seen.add(dedupeKey)
      const list = map.get(action.group) ?? []
      list.push(action)
      map.set(action.group, list)
    }
    return GROUP_ORDER.filter((g) => map.has(g)).map((g) => ({ group: g, actions: map.get(g)! }))
  }, [open])

  return (
    <Dialog
      open={open}
      onClose={close}
      label="Keyboard shortcuts"
      className="w-[min(680px,calc(100vw-24px))] max-h-[82vh]"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-line shrink-0">
        <h2 className="text-[14px] font-semibold text-ink">Keyboard shortcuts</h2>
        <button
          type="button"
          onClick={close}
          aria-label="Close shortcuts dialog"
          className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5">
        {grouped.map(({ group, actions }) => (
          <section key={group} aria-label={group}>
            <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted mb-2">{group}</h3>
            <ul className="space-y-1.5">
              {actions.map((action) => (
                <li key={action.id} className="flex items-center justify-between gap-2 text-[12px]">
                  <span className="text-ink truncate">{action.label}</span>
                  <span className="flex items-center gap-1 shrink-0">
                    {action.keys?.map((k) => (
                      <kbd
                        key={k}
                        className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-line bg-raised text-ink"
                      >
                        {formatKey(k)}
                      </kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
