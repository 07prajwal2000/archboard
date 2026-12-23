import { useRef } from 'react'
import { Minus, Plus } from 'lucide-react'
import { canvasApi } from '../canvas'
import { useStore } from '../core/store'
import { formatKey } from './keys'
import { showAnchoredPopover } from './popover'

const ZOOM_PRESETS = [0.25, 0.5, 0.75, 1, 1.5, 2, 4]

export function ZoomControl() {
  const zoom = useStore((s) => s.doc.viewport.zoom)
  const hasSelection = useStore((s) => s.selection.length > 0)
  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)

  const pct = Math.round(zoom * 100)

  return (
    <div className="pointer-events-auto flex items-center bg-panel border border-line rounded-md p-0.5 text-[12px]">
      <button
        type="button"
        onClick={() => canvasApi.zoomOut()}
        aria-label="Zoom out"
        title={`Zoom out (${formatKey('mod+-')})`}
        className="h-7 w-7 flex items-center justify-center rounded text-ink hover:bg-raised"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>

      <button
        ref={btnRef}
        type="button"
        onClick={() => showAnchoredPopover(popRef.current, btnRef.current, { align: 'center', above: true })}
        aria-haspopup="menu"
        aria-label={`Zoom level ${pct}%`}
        title="Zoom options"
        className="h-7 px-2 min-w-[48px] font-mono text-[11px] tabular-nums text-ink hover:bg-raised rounded"
      >
        {pct}%
      </button>

      <button
        type="button"
        onClick={() => canvasApi.zoomIn()}
        aria-label="Zoom in"
        title={`Zoom in (${formatKey('mod+=')})`}
        className="h-7 w-7 flex items-center justify-center rounded text-ink hover:bg-raised"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>

      <div
        ref={popRef}
        popover="auto"
        role="menu"
        aria-label="Zoom presets"
        className="w-44 bg-panel border border-line rounded-md p-1 text-ink text-[12px]"
      >
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            popRef.current?.hidePopover()
            canvasApi.zoomToFit()
          }}
          className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-raised"
        >
          <span>Fit to content</span>
          <span className="font-mono text-[10px] text-muted">{formatKey('shift+1')}</span>
        </button>
        {hasSelection && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              popRef.current?.hidePopover()
              canvasApi.zoomToFit(useStore.getState().selection)
            }}
            className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-raised"
          >
            <span>Fit selection</span>
          </button>
        )}
        <div className="my-1 border-t border-line" role="separator" />
        {ZOOM_PRESETS.map((z) => (
          <button
            key={z}
            type="button"
            role="menuitem"
            onClick={() => {
              popRef.current?.hidePopover()
              canvasApi.zoomTo(z)
            }}
            className={`w-full flex items-center justify-between px-2 py-1 rounded hover:bg-raised font-mono text-[11px] tabular-nums ${
              Math.abs(zoom - z) < 0.01 ? 'text-accent bg-accent-soft' : ''
            }`}
          >
            <span>{Math.round(z * 100)}%</span>
            {z === 1 && <span className="text-[10px] text-muted">{formatKey('mod+0')}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
