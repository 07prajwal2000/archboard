import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronRight } from 'lucide-react'
import { canCopyJpeg, runCopyAs, runExportAs, type ImageFormat, type ImageScale } from './imageExport'

const SCALES: ImageScale[] = [1, 2, 3]
const OPEN_DELAY_MS = 100
const CLOSE_DELAY_MS = 180

interface ImageFormatSubmenuProps {
  mode: 'copy' | 'export'
  label: string
  onDone: () => void
  /** Called with mouse enter on non-submenu items so sibling submenus close cleanly. */
  disabled?: boolean
}

/**
 * Reusable submenu for "Copy as" / "Copy canvas as" / "Export as".
 * Opens on hover (with delay), click, Enter, or ArrowRight; closes on ArrowLeft or Escape.
 * Flips horizontally/vertically when near viewport edges.
 */
export function ImageFormatSubmenu({ mode, label, onDone, disabled = false }: ImageFormatSubmenuProps) {
  const [open, setOpen] = useState(false)
  const [scale, setScale] = useState<ImageScale>(3)
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 })

  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const focusFirstRef = useRef(false)

  const clearTimers = () => {
    if (openTimer.current) {
      clearTimeout(openTimer.current)
      openTimer.current = null
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  useEffect(() => clearTimers, [])

  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !panelRef.current) return
    const tr = triggerRef.current.getBoundingClientRect()
    const pr = panelRef.current.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight

    // Default to right side; flip to left if overflowing the right edge.
    let left = tr.right + 2
    if (left + pr.width > vw - 8) {
      left = Math.max(8, tr.left - pr.width - 2)
    }

    let top = tr.top - 4
    if (top + pr.height > vh - 8) {
      top = Math.max(8, vh - pr.height - 8)
    }
    if (top < 8) top = 8

    setPos({ left: Math.round(left), top: Math.round(top) })

    if (focusFirstRef.current) {
      focusFirstRef.current = false
      const first = panelRef.current.querySelector<HTMLButtonElement>('button[role="menuitem"]')
      first?.focus()
    }
  }, [open])

  const scheduleOpen = () => {
    if (disabled) return
    clearTimers()
    openTimer.current = setTimeout(() => setOpen(true), OPEN_DELAY_MS)
  }

  const scheduleClose = () => {
    clearTimers()
    closeTimer.current = setTimeout(() => setOpen(false), CLOSE_DELAY_MS)
  }

  const openFromKeyboard = () => {
    if (disabled) return
    clearTimers()
    focusFirstRef.current = true
    setOpen(true)
  }

  const closeBackToTrigger = () => {
    clearTimers()
    setOpen(false)
    queueMicrotask(() => triggerRef.current?.focus())
  }

  const choose = (format: ImageFormat) => {
    clearTimers()
    setOpen(false)
    onDone()
    if (mode === 'copy') void runCopyAs(format, scale)
    else void runExportAs(format, scale)
  }

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      e.stopPropagation()
      openFromKeyboard()
    }
  }

  const onPanelKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      closeBackToTrigger()
      return
    }
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]'))
    if (!items.length) return
    const idx = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      e.stopPropagation()
      items[(idx + 1) % items.length].focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      e.stopPropagation()
      items[(idx - 1 + items.length) % items.length].focus()
    } else if (e.key === 'Home') {
      e.preventDefault()
      e.stopPropagation()
      items[0].focus()
    } else if (e.key === 'End') {
      e.preventDefault()
      e.stopPropagation()
      items[items.length - 1].focus()
    }
  }

  const jpgLabel = mode === 'copy' && !canCopyJpeg() ? 'JPG (downloads)' : 'JPG'

  return (
    <div
      className="relative"
      onMouseEnter={scheduleOpen}
      onMouseLeave={scheduleClose}
    >
      <button
        ref={triggerRef}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          clearTimers()
          if (open) setOpen(false)
          else openFromKeyboard()
        }}
        onKeyDown={onTriggerKeyDown}
        className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left text-ink disabled:opacity-40 ${
          open ? 'bg-raised' : 'hover:bg-raised'
        }`}
      >
        <span>{label}</span>
        <ChevronRight className="w-3.5 h-3.5 text-muted shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={panelRef}
          role="menu"
          aria-label={label}
          onMouseEnter={clearTimers}
          onMouseLeave={scheduleClose}
          onKeyDown={onPanelKeyDown}
          style={{ position: 'fixed', left: `${pos.left}px`, top: `${pos.top}px` }}
          className="w-48 bg-panel border border-line rounded-md p-1 text-ink text-[12px] z-50"
        >
          <div className="px-2 py-1 flex items-center justify-between gap-2 border-b border-line mb-1">
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted">Scale</span>
            <div role="group" aria-label="Image scale" className="flex items-center gap-0.5 bg-raised border border-line rounded p-0.5">
              {SCALES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={scale === s}
                  onClick={() => setScale(s)}
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] leading-none transition-colors ${
                    scale === s ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => choose('png')}
            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left hover:bg-raised"
          >
            <span>PNG</span>
            <span className="font-mono text-[10px] text-muted">{scale}x</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => choose('jpg')}
            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left hover:bg-raised"
          >
            <span>{jpgLabel}</span>
            <span className="font-mono text-[10px] text-muted">{scale}x</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => choose('svg')}
            className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left hover:bg-raised"
          >
            <span>SVG</span>
            <span className="font-mono text-[10px] text-muted">vector</span>
          </button>
        </div>
      )}
    </div>
  )
}
