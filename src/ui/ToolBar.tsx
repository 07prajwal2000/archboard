import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { openMermaid } from './actions'
import {
  ArrowRight,
  Circle,
  Diamond,
  Ellipsis,
  Eraser,
  Frame,
  Hand,
  Lock,
  Minus,
  MousePointer2,
  Workflow,
  Pencil,
  Pointer,
  Square,
  StickyNote,
  Type,
  Unlock,
} from 'lucide-react'
import { setTool, useStore } from '../core/store'
import type { Tool } from '../core/types'
import { TOOL_META, type ToolMeta } from './actions'
import { showAnchoredPopover } from './popover'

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
  note: <StickyNote className="w-3.5 h-3.5" />,
  frame: <Frame className="w-3.5 h-3.5" />,
  eraser: <Eraser className="w-3.5 h-3.5" />,
  laser: <Pointer className="w-3.5 h-3.5" />,
}

const buttonClass = (isActive: boolean) =>
  `relative h-8 min-w-8 px-1 flex items-center justify-center rounded shrink-0 transition-colors ${
    isActive ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-raised'
  }`

function Face({ icon, hint, isActive }: { icon: ReactNode; hint?: string; isActive: boolean }) {
  return (
    <>
      <span className="-translate-x-0.5 -translate-y-0.5">{icon}</span>
      {hint && (
        <span aria-hidden="true" className={`absolute bottom-0.5 right-1 text-[9px] font-mono leading-none ${isActive ? 'text-accent' : 'text-muted'}`}>
          {hint}
        </span>
      )}
    </>
  )
}

const titleOf = ({ label, keys }: ToolMeta) => `${label} (${keys.map((k) => k.toUpperCase()).join(' / ')})`

export function ToolBar() {
  const active = useStore((s) => s.tool)
  const locked = useStore((s) => s.toolLocked)

  return (
    <div
      role="toolbar"
      aria-label="Drawing tools"
      className="pointer-events-auto flex flex-wrap justify-center items-center gap-0.5 bg-panel border border-line rounded-md p-1 max-w-[calc(100vw-16px)]"
    >
      {TOOL_META.filter((t) => !t.more).map((t) => {
        const isActive = active === t.tool
        return (
          <button
            key={t.tool}
            type="button"
            onClick={() => setTool(t.tool)}
            aria-label={t.label}
            aria-pressed={isActive}
            title={titleOf(t)}
            className={buttonClass(isActive)}
          >
            <Face icon={TOOL_ICON[t.tool]} hint={t.keys[0].toUpperCase()} isActive={isActive} />
          </button>
        )
      })}

      <MoreTools active={active} />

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

function MoreTools({ active }: { active: Tool }) {
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const grouped = TOOL_META.filter((t) => t.more)
  const current = grouped.find((t) => t.tool === active)
  const items = () => Array.from(menu.current!.querySelectorAll<HTMLButtonElement>('button'))

  // A shortcut pressed while the menu is open picks a tool too.
  useEffect(() => menu.current?.hidePopover(), [active])

  const open = () => {
    showAnchoredPopover(menu.current, button.current, { align: 'center' })
    if (menu.current!.matches(':popover-open')) (items()[grouped.findIndex((t) => t.tool === active)] ?? items()[0]).focus()
  }

  const pick = (tool: Tool) => {
    menu.current!.hidePopover()
    setTool(tool)
    // Dropped first, so that the canvas is not framed as if it had been tabbed into.
    ;(document.activeElement as HTMLElement | null)?.blur()
    document.querySelector<HTMLElement>('[data-canvas]')?.focus({ preventScroll: true })
  }

  // Keys used here must not reach the window's shortcuts, where arrows nudge and Enter edits the selection.
  const onMenuKeyDown = (e: KeyboardEvent) => {
    const all = items(), at = all.indexOf(document.activeElement as HTMLButtonElement)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key]
    if (to !== undefined) all[(to + all.length) % all.length].focus()
    else if (e.key === 'Escape') {
      menu.current!.hidePopover()
      button.current!.focus()
    } else if (e.key === 'Tab') return menu.current!.hidePopover()
    else if (e.key !== 'Enter' && e.key !== ' ') return
    e.stopPropagation()
    // Enter and Space still have to click the item.
    if (e.key !== 'Enter' && e.key !== ' ') e.preventDefault()
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        // Tells the browser this button owns the menu, so that pressing it again closes rather than reopens.
        popoverTarget="more-tools"
        onClick={(e) => {
          e.preventDefault()
          open()
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            if (!menu.current!.matches(':popover-open')) open()
          } else if (e.key !== 'Enter' && e.key !== ' ') return
          e.stopPropagation()
        }}
        aria-haspopup="menu"
        aria-label={current ? `More tools, ${current.label} active` : 'More tools'}
        title={current ? titleOf(current) : 'More tools'}
        className={buttonClass(!!current)}
      >
        <Face
          icon={current ? TOOL_ICON[current.tool] : <Ellipsis className="w-3.5 h-3.5" />}
          hint={current?.keys[0].toUpperCase()}
          isActive={!!current}
        />
      </button>

      <div
        ref={menu}
        id="more-tools"
        popover="auto"
        role="menu"
        aria-label="More tools"
        onKeyDown={onMenuKeyDown}
        className="w-44 bg-panel border border-line rounded-md p-1 text-ink text-[12px]"
      >
        {grouped.map((t) => (
          <button
            key={t.tool}
            type="button"
            role="menuitemradio"
            aria-checked={active === t.tool}
            onClick={() => pick(t.tool)}
            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left ${
              active === t.tool ? 'bg-accent-soft text-accent' : 'hover:bg-raised'
            }`}
          >
            {TOOL_ICON[t.tool]}
            <span className="flex-1">{t.label}</span>
            <span className="font-mono text-[10px] text-muted">{t.keys[0].toUpperCase()}</span>
          </button>
        ))}
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            menu.current!.hidePopover()
            openMermaid()
          }}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-left border-t border-line hover:bg-raised"
        >
          <Workflow className="w-3.5 h-3.5" />
          <span className="flex-1">Mermaid diagram</span>
        </button>
      </div>
    </>
  )
}
