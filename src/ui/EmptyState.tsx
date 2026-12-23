import { useStore } from '../core/store'
import { formatKey } from './keys'

export function EmptyState() {
  const count = useStore((s) => s.doc.elements.length)
  if (count > 0) return null

  const hints = [
    { key: 'R', label: 'Rectangle' },
    { key: 'A', label: 'Arrow' },
    { key: '/', label: 'Insert component' },
    { key: formatKey('mod+k'), label: 'Command palette' },
  ]

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 flex items-center justify-center p-6"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-[13px] font-medium text-muted">Blank canvas</p>
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
          {hints.map((h) => (
            <span key={h.key} className="inline-flex items-center gap-1.5 text-[12px] text-muted">
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-line bg-panel text-ink">
                {h.key}
              </kbd>
              <span>{h.label}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
