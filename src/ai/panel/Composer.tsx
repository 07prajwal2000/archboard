import { ArrowUp, Square, X } from 'lucide-react'
import { useLayoutEffect, useState, type RefObject } from 'react'
import { setHighlight } from '../../canvas'
import { useStore } from '../../core/store'
import { useChips } from '../index'
import { recipes } from '../prompt'
import { focusCanvas, iconButton } from './ui'

export interface Draft { text: string; recipe?: string }

interface Props {
  draft: Draft
  setDraft: (d: Draft) => void
  busy: boolean
  inputRef: RefObject<HTMLTextAreaElement | null>
  onSend: (text: string, recipe: string | undefined, attached: string[]) => void
  onStop: () => void
  footer: React.ReactNode
  /** Model and edit mode, beside Send. */
  controls: React.ReactNode
}

const chip = 'flex items-center gap-1 h-5 pl-1.5 rounded border border-line bg-raised text-[11px]'

export function Composer({ draft, setDraft, busy, inputRef, onSend, onStop, footer, controls }: Props) {
  const chips = useChips((s) => s.chips)
  const elements = useStore((s) => s.doc.elements)
  const here = new Set(elements.map((e) => e.id))
  // Deleted objects drop out.
  const shown = chips.map((ids, i) => ({ i, ids: ids.filter((id) => here.has(id)) })).filter((c) => c.ids.length)
  const [at, setAt] = useState(0)
  const typed = /^\/([\w-]*)$/.exec(draft.text)?.[1]
  const menu = typed === undefined ? [] : recipes.filter((r) => r.name.includes(typed))
  const active = menu[Math.min(at, menu.length - 1)]

  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`
  }, [draft.text, inputRef])

  const choose = (name: string) => {
    setDraft({ text: '', recipe: name })
    inputRef.current?.focus()
  }
  const submit = () => {
    const text = draft.text.trim()
    if (busy || (!text && !draft.recipe)) return
    onSend(text, draft.recipe, [...new Set(shown.flatMap((c) => c.ids))])
    setDraft({ text: '' })
    useChips.setState({ chips: [] })
    setHighlight([])
  }
  const remove = (index: number) => {
    useChips.setState({ chips: chips.filter((_, i) => i !== index) })
    setHighlight([])
    inputRef.current?.focus()
  }

  return (
    <div className="relative shrink-0 border-t border-line p-2 space-y-1.5">
      {menu.length > 0 && (
        <ul role="listbox" aria-label="Recipes" id="ai-recipes" className="max-h-48 overflow-y-auto rounded border border-line bg-panel py-1">
          {menu.map((r) => (
            <li
              key={r.name}
              id={`ai-recipe-${r.name}`}
              role="option"
              aria-selected={r === active}
              onPointerDown={(e) => { e.preventDefault(); choose(r.name) }}
              className={`cursor-pointer px-2 py-1 ${r === active ? 'bg-accent-soft' : 'hover:bg-raised'}`}
              ref={(el) => { if (r === active) el?.scrollIntoView({ block: 'nearest' }) }}
            >
              <div className="font-mono text-[11px]">/{r.name}</div>
              <div className="text-[11px] text-muted">{r.description}</div>
            </li>
          ))}
        </ul>
      )}
      {(shown.length > 0 || draft.recipe) && (
        <div className="flex flex-wrap gap-1">
          {draft.recipe && (
            <span className={chip}>
              <span className="font-mono text-accent">/{draft.recipe}</span>
              <button type="button" aria-label={`Remove recipe ${draft.recipe}`} onClick={() => setDraft({ text: draft.text })} className={`${iconButton} !h-4 !w-4`}>
                <X className="w-3 h-3" />
              </button>
            </span>
          )}
          {shown.map(({ i, ids }) => (
            <span
              key={i}
              className={chip}
              onPointerEnter={() => setHighlight(ids)}
              onPointerLeave={() => setHighlight([])}
              onFocus={() => setHighlight(ids)}
              onBlur={() => setHighlight([])}
            >
              <span tabIndex={0}>{ids.length === 1 ? '1 object' : `${ids.length} objects`}</span>
              <button type="button" aria-label="Remove attached objects" onClick={() => remove(i)} className={`${iconButton} !h-4 !w-4`}>
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={inputRef}
        value={draft.text}
        rows={2}
        aria-label="Message"
        aria-controls={menu.length ? 'ai-recipes' : undefined}
        aria-activedescendant={active ? `ai-recipe-${active.name}` : undefined}
        placeholder={draft.recipe ? 'Add details, or press Enter' : 'Ask, or type / for recipes'}
        onChange={(e) => { setDraft({ ...draft, text: e.target.value }); setAt(0) }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (active && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            setAt((Math.min(at, menu.length - 1) + (e.key === 'ArrowDown' ? 1 : menu.length - 1)) % menu.length)
          } else if (active && (e.key === 'Enter' || e.key === 'Tab')) {
            e.preventDefault()
            choose(active.name)
          } else if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          } else if (e.key === 'Escape') {
            e.preventDefault()
            if (menu.length) setDraft({ ...draft, text: '' })
            else focusCanvas()
          }
        }}
        className="block w-full resize-none rounded border border-line bg-raised px-2 py-1.5 text-[13px] leading-snug outline-none focus:border-accent"
      />
      <div className="flex items-center gap-1">
        {controls}
        {busy ? (
          // The button goes away once stopped, so the focus moves first.
          <button type="button" onClick={() => { inputRef.current?.focus(); onStop() }} className="h-6 px-2 flex items-center gap-1 rounded border border-line text-[11px] font-medium hover:bg-raised">
            <Square className="w-3 h-3" /> Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={!draft.text.trim() && !draft.recipe}
            className="h-6 px-2 flex items-center gap-1 rounded border border-accent bg-accent text-panel text-[11px] font-medium hover:opacity-90 disabled:opacity-40"
          >
            <ArrowUp className="w-3 h-3" /> Send
          </button>
        )}
      </div>
      {footer && <div className="truncate text-[10px] text-muted">{footer}</div>}
    </div>
  )
}
