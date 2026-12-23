import type { ReactNode } from 'react'
import {
  ArrowRight,
  Circle,
  Diamond,
  Eraser,
  Frame,
  Hand,
  Lock,
  Minus,
  MousePointer2,
  Pencil,
  Pointer,
  Square,
  Type,
  Unlock,
} from 'lucide-react'
import { setTool, useStore } from '../core/store'
import type { Tool } from '../core/types'
import { TOOL_META } from './actions'

const TOOL_ICON: Record<Tool, ReactNode> = {
  select: <MousePointer2 className="w-3.5 h-3.5" />,
  hand: <Hand className="w-3.5 h-3.5" />,
  rect: <Square className="w-3.5 h-3.5" />,
  ellipse: <Circle className="w-3.5 h-3.5" />,
  diamond: <Diamond className="w-3.5 h-3.5" />,
  arrow: <ArrowRight className="w-3.5 h-3.5" />,
  line: <Minus className="w-3.5 h-3.5" />,
  draw: <Pencil className="w-3.5 h-3.5" />,
  text: <Type className="w-3.5 h-3.5" />,
  frame: <Frame className="w-3.5 h-3.5" />,
  eraser: <Eraser className="w-3.5 h-3.5" />,
  laser: <Pointer className="w-3.5 h-3.5" />,
}

export function ToolBar() {
  const active = useStore((s) => s.tool)
  const locked = useStore((s) => s.toolLocked)

  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      className="pointer-events-auto flex items-center gap-0.5 bg-panel border border-line rounded-md p-1 max-w-[calc(100vw-16px)] overflow-x-auto"
    >
      {TOOL_META.map(({ tool, label, keys }) => {
        const isActive = active === tool
        const primaryKey = keys[0].toUpperCase()
        const title = `${label} (${keys.map((k) => k.toUpperCase()).join(' / ')})`
        return (
          <button
            key={tool}
            type="button"
            onClick={() => setTool(tool)}
            aria-label={label}
            aria-pressed={isActive}
            title={title}
            className={`relative h-8 min-w-8 px-1 flex items-center justify-center rounded shrink-0 transition-colors ${
              isActive
                ? 'bg-accent-soft text-accent'
                : 'text-ink hover:bg-raised'
            }`}
          >
            <span className="-translate-x-0.5 -translate-y-0.5">{TOOL_ICON[tool]}</span>
            <span
              aria-hidden="true"
              className={`absolute bottom-0.5 right-1 text-[9px] font-mono leading-none ${
                isActive ? 'text-accent' : 'text-muted'
              }`}
            >
              {primaryKey}
            </span>
          </button>
        )
      })}

      <div className="w-px h-5 bg-line mx-1 shrink-0" aria-hidden="true" />

      <button
        type="button"
        onClick={() => useStore.setState((s) => ({ toolLocked: !s.toolLocked }))}
        aria-label="Keep active tool selected"
        aria-pressed={locked}
        title="Keep active tool selected (Q)"
        className={`relative h-8 min-w-8 px-1 flex items-center justify-center rounded shrink-0 transition-colors ${
          locked ? 'bg-accent-soft text-accent' : 'text-muted hover:text-ink hover:bg-raised'
        }`}
      >
        <span className="-translate-x-0.5 -translate-y-0.5">
          {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
        </span>
        <span
          aria-hidden="true"
          className={`absolute bottom-0.5 right-1 text-[9px] font-mono leading-none ${
            locked ? 'text-accent' : 'text-muted'
          }`}
        >
          Q
        </span>
      </button>
    </div>
  )
}
