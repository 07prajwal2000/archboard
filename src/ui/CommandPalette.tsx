import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileText, LayoutTemplate, Loader2, Search, Sparkles } from 'lucide-react'
import { canvasApi } from '../canvas'
import { insertAt } from '../core/commands'
import { listDocs, openDoc, type DocMeta } from '../io'
import { catalog, templates } from '../shapes'
import { announce, getAllActions, useUiStore } from './actions'
import {
  cloudDisplayName,
  cloudIconDataUrl,
  ensureCloudModule,
  insertCloudIconAt,
  requestCloudPack,
  useCloudStore,
  withLoadRows,
  type CloudMeta,
} from './cloud'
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
  /** 'load' fetches an icon pack and leaves the palette open. */
  kind: 'action' | 'catalog' | 'template' | 'canvas' | 'cloud' | 'load'
  busy?: boolean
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
  const cloudStatus = useCloudStore((s) => s.status)
  const statusMessage = useUiStore((s) => s.statusMessage)

  const [query, setQuery] = useState('')
  /** The selected row. Null, or a row that is gone, means the first. */
  const [activeId, setActiveId] = useState<string | null>(null)
  const [docs, setDocs] = useState<DocMeta[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const shownId = useRef<string | null>(null)
  /** Whether the user typed or moved the selection since asking for a pack. */
  const touched = useRef(false)

  // Runs before the new icons are drawn: a selection the user made stays on its row, otherwise the first result is it.
  useEffect(
    () =>
      useCloudStore.subscribe((s, prev) => {
        if (s.packs !== prev.packs) setActiveId(touched.current ? shownId.current : null)
      }),
    [],
  )

  const close = () => useUiStore.setState({ paletteOpen: false })

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveId(null)
    queueMicrotask(() => inputRef.current?.focus())
    // Only the small module with the list of providers. A pack is fetched when its row is pressed, never before.
    void ensureCloudModule()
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

    {
      for (const a of getAllActions()) {
        if (a.id === 'ui.palette' || (mode !== 'all' && a.id !== 'ui.insert.mermaid')) continue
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

  const results = useMemo(() => {
    const matches = fuzzySearch(items, query, (it) => [it.label, it.subtitle, ...it.keywords])
    return matches.map((r) => r.item).slice(0, 80)
  }, [items, query])

  const loadPack = (meta: CloudMeta) => {
    // Back to the search box at once, caret where it was, to type on while the pack loads.
    inputRef.current?.focus()
    const { status } = useCloudStore.getState()
    if (status[meta.id] === 'loading') return
    touched.current = Object.values(status).includes('loading')
    announce(`Loading ${meta.label} icons…`)
    void requestCloudPack(meta.id).then(() => {
      if (useCloudStore.getState().status[meta.id] === 'error') announce(`Couldn't load ${meta.label} icons.`)
    })
  }

  // Added after the cut to 80, so that they cannot fall off it.
  const loadRows = clouds
    .filter((meta) => !cloudPacks[meta.id])
    .map((meta) => {
      const state = cloudStatus[meta.id]
      const row: PaletteItem = {
        id: `load:${meta.id}`,
        label:
          state === 'loading' ? `Loading ${meta.label} icons…`
          : state === 'error' ? `Couldn't load ${meta.label} icons. Retry`
          : `Load ${meta.label} icons`,
        subtitle: `${meta.count} icons`,
        category: meta.label,
        keywords: [],
        kind: 'load',
        busy: state === 'loading',
        run: () => loadPack(meta),
      }
      return { id: meta.id, row }
    })
  const ranked = withLoadRows(results, loadRows, query)
  const activeIdx = Math.max(0, ranked.findIndex((it) => it.id === activeId))
  shownId.current = ranked[activeIdx]?.id ?? null

  const select = (idx: number) => {
    touched.current = true
    setActiveId(ranked[idx]?.id ?? null)
  }

  useEffect(() => {
    itemRefs.current[activeIdx]?.scrollIntoView({ block: 'nearest' })
  }, [activeIdx])

  const runItem = (item: PaletteItem | undefined) => {
    if (!item || item.disabled) return
    if (item.kind === 'load') return item.run()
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
          onChange={(e) => {
            touched.current = true
            setQuery(e.target.value)
            setActiveId(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              if (ranked.length) select((activeIdx + 1) % ranked.length)
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              if (ranked.length) select((activeIdx - 1 + ranked.length) % ranked.length)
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
        {results.length === 0 && (
          <p className="py-8 text-center text-[12px] text-muted">
            {query ? `No results for “${query}”.` : 'No items available.'}
          </p>
        )}
        {ranked.map((item, idx) => {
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
              aria-disabled={item.busy || undefined}
              onMouseMove={() => {
                if (activeIdx !== idx) select(idx)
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
                ) : item.kind === 'load' ? (
                  item.busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />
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
        })}
      </div>
      {/* The app's own status region is inert behind a modal dialog, so announcements are repeated in here. */}
      <p role="status" className="sr-only">{statusMessage}</p>
    </Dialog>
  )
}
