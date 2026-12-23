import { X } from 'lucide-react'
import { useRef } from 'react'
import { AiSlot } from '../ai'
import { openRightTab, useUiStore, type RightTab } from './actions'
import { Inspector } from './Inspector'
import { ResizeHandle } from './ResizeHandle'

const TABS: { id: RightTab; label: string }[] = [
  { id: 'inspector', label: 'Inspector' },
  { id: 'chat', label: 'AI chat' },
]

/** The Inspector and the AI chat share this slot and its width. */
export function RightPanel() {
  const open = useUiStore((s) => s.rightOpen)
  const tab = useUiStore((s) => s.rightTab)
  const rightWidth = useUiStore((s) => s.rightWidth)
  const leftOpen = useUiStore((s) => s.leftOpen)
  const leftWidth = useUiStore((s) => s.leftWidth)
  const panelRef = useRef<HTMLElement>(null)

  if (!open) return null

  return (
    <aside
      ref={panelRef}
      aria-label={tab === 'chat' ? 'AI chat' : 'Inspector'}
      style={{ width: `${rightWidth}px` }}
      className="relative shrink-0 h-full bg-panel border-l border-line flex flex-col z-10 max-md:!w-[min(360px,100vw)] max-md:absolute max-md:right-0 max-md:top-0 max-md:bottom-0 max-md:z-30"
    >
      <ResizeHandle
        side="right"
        width={rightWidth}
        otherOpenWidth={leftOpen ? leftWidth : 0}
        panelRef={panelRef}
        onCommit={(next) => useUiStore.setState({ rightWidth: next })}
        label="Resize right panel"
      />
      <div className="h-8 px-2 border-b border-line flex items-stretch justify-between shrink-0">
        <div
          role="tablist"
          aria-label="Right panel"
          className="flex gap-1"
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
            e.preventDefault()
            e.stopPropagation()
            const next = tab === 'chat' ? 'inspector' : 'chat'
            openRightTab(next)
            e.currentTarget.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus()
          }}
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              data-tab={t.id}
              aria-selected={tab === t.id}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => openRightTab(t.id)}
              className={`px-2 text-[11px] font-semibold tracking-wide uppercase border-b-2 -mb-px ${
                tab === t.id ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => useUiStore.setState({ rightOpen: false })}
          aria-label="Close panel"
          className="my-1 h-6 w-6 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      {tab === 'chat' ? <AiSlot /> : <Inspector />}
    </aside>
  )
}
