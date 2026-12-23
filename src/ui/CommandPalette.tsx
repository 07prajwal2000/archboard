import { useEffect, useMemo, useRef, useState } from 'react'
import { FileText, LayoutTemplate, Search, Sparkles } from 'lucide-react'
import { canvasApi } from '../canvas'
import { insertAt } from '../core/commands'
import { listDocs, openDoc, type DocMeta } from '../io'
import { catalog, templates } from '../shapes'
import { announce, getAllActions, useUiStore } from './actions'
import { cloudDisplayName, cloudIconDataUrl, insertCloudIconAt, useCloudStore } from './cloud'
import { Dialog } from './Dialog'
import { fuzzySearch } from './fuzzy'
import { IconPreview } from './IconPicker'
import { formatKey } from './keys'

interface PaletteItem {
  id: string
  label: string
  subtitle: string
  category: string
  keywords: string[]
  keys?: string[]
  kind: 'action' | 'catalog' | 'template' | 'canvas' | 'cloud'
  icon?: string
  iconUrl?: string
  disabled?: boolean
  run: () => void
}

export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen)
  const mode = useUiStore((s) => s.paletteMode)
  const clouds = useCloudStore((s) => s.clouds)
  const cloudPacks = useCloudStore((s) => s.packs)

  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const [docs, setDocs] = useState<DocMeta[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  const close = () => useUiStore.setState({ paletteOpen: false })

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveIdx(0)
    queueMicrotask(() => inputRef.current?.focus())
    if (mode === 'all') {
      let alive = true
      void listDocs()
        .then((list) => {
          if (alive) setDocs(list)
        })
        .catch(() => {
          if (alive) setDocs([])
        })
      return () => {
        alive = false
      }
    }
  }, [open, mode])

  const items = useMemo<PaletteItem[]>(() => {
    if (!open) return []
    const out: PaletteItem[] = []

    // Catalog items & templates are shown in both modes.
    for (const c of catalog) {
      out.push({
        id: `catalog:${c.id}`,
        label: c.label,
        subtitle: c.category,
        category: 'Components',
        keywords: [c.category, ...c.keywords],
        kind: 'catalog',
        icon: c.icon,
        run: () => {
          insertAt(c.create(), canvasApi.center())
          announce(`Inserted ${c.label}`)
        },
      })
    }

    for (const t of templates) {
      out.push({
        id: `template:${t.id}`,
        label: t.label,
        subtitle: t.description,
        category: 'Templates',
        keywords: [t.description, 'template'],
        kind: 'template',
        run: () => {
          insertAt(t.create(), canvasApi.center())
          announce(`Inserted template ${t.label}`)
        },
      })
    }

    for (const meta of clouds) {
      const pack = cloudPacks[meta.id]
      if (!pack) continue
      for (const ic of pack) {
        out.push({
          id: `cloud:${meta.id}:${ic.id}`,
          label: cloudDisplayName(ic),
          subtitle: `${meta.label} · ${ic.label}`,
          category: meta.label,
          keywords: [meta.label, meta.id, ic.label, ic.category, ...ic.keywords],
          kind: 'cloud',
          iconUrl: cloudIconDataUrl(ic),
          run: () => {
            insertCloudIconAt(ic, canvasApi.center())
            announce(`Inserted ${cloudDisplayName(ic)}`)
          },
        })
      }
    }

    if (mode === 'all') {
      for (const a of getAllActions()) {
        if (a.id === 'ui.palette') continue
        out.push({
          id: `action:${a.id}`,
          label: a.label,
          subtitle: a.group,
          category: a.group,
          keywords: [a.group, a.id],
          keys: a.keys,
          kind: 'action',
          disabled: a.enabled ? !a.enabled() : false,
          run: () => a.run(),
        })
      }

      for (const d of docs) {
        out.push({
          id: `canvas:${d.id}`,
          label: d.name,
          subtitle: `${d.count} element${d.count === 1 ? '' : 's'}`,
          category: 'Canvases',
          keywords: ['canvas', 'open', 'switch'],
          kind: 'canvas',
          run: () => {
            void openDoc(d.id)
          },
        })
      }
    }

    return out
  }, [open, mode, docs, clouds, cloudPacks])

  const ranked = useMemo(() => {
    const matches = fuzzySearch(items, query, (it) => [it.label, it.subtitle, ...it.keywords])
    return matches.map((r) => r.item).slice(0, 80)
  }, [items, query])

  useEffect(() => {
    setActiveIdx(0)
  }, [query, mode])

  useEffect(() => {
    itemRefs.current[activeIdx]?.scrollIntoView({ block: 'nearest' })
  }, [activeIdx])

  const runItem = (item: PaletteItem | undefined) => {
    if (!item || item.disabled) return
    close()
    queueMicrotask(() => item.run())
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      label={mode === 'insert' ? 'Insert component or template' : 'Command palette'}
      className="w-[min(560px,calc(100vw-24px))] max-h-[min(480px,80vh)] mt-[12vh]"
    >
      <div className="flex items-center gap-2 px-3 py-2 border-b border-line focus-within:border-accent">
        <Search className="w-4 h-4 text-muted shrink-0" />
        <input
          ref={inputRef}
          id="palette-search"
          name="palette-search"
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-listbox"
          aria-activedescendant={ranked[activeIdx] ? `palette-opt-${activeIdx}` : undefined}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActiveIdx((i) => (ranked.length ? (i + 1) % ranked.length : 0))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActiveIdx((i) => (ranked.length ? (i - 1 + ranked.length) % ranked.length : 0))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              runItem(ranked[activeIdx])
            }
          }}
          placeholder={
            mode === 'insert'
              ? 'Insert component or template…'
              : 'Type a command, component, template, or canvas…'
          }
          className="flex-1 bg-transparent text-[13px] text-ink placeholder:text-muted outline-none focus-visible:outline-none"
        />
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => useUiStore.setState({ paletteMode: mode === 'all' ? 'insert' : 'all' })}
            className="text-[10px] font-medium px-1.5 py-0.5 rounded border border-line bg-raised text-muted hover:text-ink"
          >
            {mode === 'insert' ? 'All' : 'Insert'}
          </button>
          <kbd className="font-mono text-[10px] px-1 py-0.5 rounded border border-line bg-raised text-muted">
            Esc
          </kbd>
        </div>
      </div>

      <div id="palette-listbox" role="listbox" className="flex-1 overflow-y-auto p-1.5">
        {ranked.length === 0 ? (
          <p className="py-8 text-center text-[12px] text-muted">
            {query ? `No results for “${query}”.` : 'No items available.'}
          </p>
        ) : (
          ranked.map((item, idx) => {
            const active = idx === activeIdx
            return (
              <button
                key={item.id}
                id={`palette-opt-${idx}`}
                ref={(el) => {
                  itemRefs.current[idx] = el
                }}
                type="button"
                role="option"
                aria-selected={active}
                disabled={item.disabled}
                onMouseMove={() => {
                  if (activeIdx !== idx) setActiveIdx(idx)
                }}
                onClick={() => runItem(item)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded text-left text-[12px] disabled:opacity-40 ${
                  active ? 'bg-accent-soft text-ink' : 'text-ink hover:bg-raised'
                }`}
              >
                <span className="w-4 h-4 flex items-center justify-center shrink-0 text-muted">
                  {item.kind === 'cloud' && item.iconUrl ? (
                    <img src={item.iconUrl} alt="" loading="lazy" decoding="async" className="w-3.5 h-3.5 object-contain" />
                  ) : item.kind === 'catalog' ? (
                    <IconPreview id={item.icon ?? null} size={14} />
                  ) : item.kind === 'template' ? (
                    <LayoutTemplate className="w-3.5 h-3.5" />
                  ) : item.kind === 'canvas' ? (
                    <FileText className="w-3.5 h-3.5" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                </span>
                <span className="flex-1 min-w-0 truncate font-medium">{item.label}</span>
                <span className="text-[11px] text-muted truncate max-w-[160px] hidden sm:inline">
                  {item.subtitle}
                </span>
                {item.keys?.[0] && (
                  <kbd className="font-mono text-[10px] px-1 py-px rounded border border-line bg-panel text-muted shrink-0">
                    {formatKey(item.keys[0])}
                  </kbd>
                )}
              </button>
            )
          })
        )}
      </div>
    </Dialog>
  )
}
