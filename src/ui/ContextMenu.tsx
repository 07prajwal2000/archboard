import { useEffect, useRef } from 'react'
import { canvasActions } from '../canvas'
import { useStore } from '../core/store'
import { addSelectionToChat, closeContextMenu, openPalette, useUiStore } from './actions'
import { formatKey } from './keys'
import { ImageFormatSubmenu } from './MenuSubmenu'
import { positionPopoverAt } from './popover'

interface MenuEntry {
  id: string
  label: string
  keys?: string
  danger?: boolean
  disabled?: boolean
  separatorBefore?: boolean
  run: () => void
}

function fromCanvas(id: string, overrides: Partial<MenuEntry> = {}): MenuEntry[] {
  const action = canvasActions.find((a) => a.id === id)
  if (!action) return []
  return [
    {
      id,
      label: overrides.label ?? action.label,
      keys: overrides.keys ?? (action.keys?.[0] ? formatKey(action.keys[0]) : undefined),
      danger: overrides.danger,
      disabled: overrides.disabled ?? (action.enabled ? !action.enabled() : false),
      separatorBefore: overrides.separatorBefore,
      run: () => action.run(),
    },
  ]
}

export function ContextMenu() {
  const { open, x, y } = useUiStore((s) => s.contextMenu)
  const selection = useStore((s) => s.selection)
  const allEls = useStore((s) => s.doc.elements)
  const popRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const pop = popRef.current
    if (!pop) return
    if (open) {
      if (!pop.matches(':popover-open')) {
        pop.showPopover()
      }
      positionPopoverAt(pop, x, y, { align: 'left', gap: 0 })
      queueMicrotask(() => {
        const first = pop.querySelector<HTMLButtonElement>(
          ':scope > div > button[role="menuitem"]:not(:disabled), :scope > div > div > button[role="menuitem"]:not(:disabled)',
        )
        first?.focus()
      })
    } else if (pop.matches(':popover-open')) {
      pop.hidePopover()
    }
  }, [open, x, y])

  useEffect(() => {
    const pop = popRef.current
    if (!pop) return
    const onToggle = (e: Event) => {
      const te = e as ToggleEvent
      if (te.newState === 'closed') closeContextMenu()
    }
    pop.addEventListener('toggle', onToggle)
    return () => pop.removeEventListener('toggle', onToggle)
  }, [])

  const selected = allEls.filter((e) => selection.includes(e.id))
  const hasSel = selected.length > 0
  const allLocked = hasSel && selected.every((e) => e.locked)

  const topEntries: MenuEntry[] = hasSel
    ? [
        ...fromCanvas('edit.copy'),
        ...fromCanvas('edit.cut'),
        ...fromCanvas('edit.paste'),
      ]
    : [...fromCanvas('edit.paste')]

  const bottomEntries: MenuEntry[] = hasSel
    ? [
        ...fromCanvas('edit.duplicate', { separatorBefore: true }),
        ...fromCanvas('edit.delete', { danger: true }),
        ...fromCanvas('arrange.front', { separatorBefore: true }),
        ...fromCanvas('arrange.forward'),
        ...fromCanvas('arrange.backward'),
        ...fromCanvas('arrange.back'),
        ...fromCanvas('arrange.group', { separatorBefore: true }),
        ...fromCanvas('arrange.ungroup'),
        ...fromCanvas('arrange.lock', { label: allLocked ? 'Unlock' : 'Lock' }),
        ...fromCanvas('view.zoomSelection', { separatorBefore: true }),
        { id: 'ai', label: 'Add to AI chat', separatorBefore: true, run: addSelectionToChat },
      ]
    : [
        { id: 'insert', label: 'Insert component…', keys: '/', separatorBefore: true, run: () => openPalette('insert') },
        { id: 'palette', label: 'Command palette…', keys: formatKey('mod+k'), run: () => openPalette('all') },
        ...fromCanvas('edit.selectAll', { separatorBefore: true, disabled: allEls.length === 0 }),
        ...fromCanvas('view.zoomFit'),
        ...fromCanvas('view.zoomReset'),
      ]

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget && (e.target as HTMLElement).closest('[role="menu"]') !== e.currentTarget) {
      return
    }
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>(
        ':scope > div > button[role="menuitem"]:not(:disabled), :scope > div > div > button[role="menuitem"]:not(:disabled)',
      ),
    )
    if (!items.length) return
    const idx = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      items[(idx + 1) % items.length].focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      items[(idx - 1 + items.length) % items.length].focus()
    } else if (e.key === 'Home') {
      e.preventDefault()
      items[0].focus()
    } else if (e.key === 'End') {
      e.preventDefault()
      items[items.length - 1].focus()
    }
  }

  const renderEntry = (entry: MenuEntry) => (
    <div key={entry.id}>
      {entry.separatorBefore && <div className="my-1 border-t border-line" role="separator" />}
      <button
        type="button"
        role="menuitem"
        disabled={entry.disabled}
        onClick={() => {
          closeContextMenu()
          entry.run()
        }}
        className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left hover:bg-raised disabled:opacity-40 ${
          entry.danger ? 'text-danger' : 'text-ink'
        }`}
      >
        <span>{entry.label}</span>
        {entry.keys && <span className="font-mono text-[10px] text-muted">{entry.keys}</span>}
      </button>
    </div>
  )

  return (
    <div
      ref={popRef}
      popover="auto"
      role="menu"
      aria-label="Context menu"
      onKeyDown={onKeyDown}
      className="w-56 bg-panel border border-line rounded-md p-1 text-ink text-[12px] overflow-visible"
    >
      {topEntries.map(renderEntry)}
      <div>
        <ImageFormatSubmenu
          mode="copy"
          label={hasSel ? 'Copy as' : 'Copy canvas as'}
          disabled={!hasSel && allEls.length === 0}
          onDone={closeContextMenu}
        />
      </div>
      {bottomEntries.map(renderEntry)}
    </div>
  )
}
