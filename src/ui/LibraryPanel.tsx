import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight, LayoutTemplate, Search, Trash2, Upload, X } from 'lucide-react'
import { canvasApi } from '../canvas'
import { addElements, insertAt } from '../core/commands'
import type { CatalogItem } from '../core/contracts'
import { addFile, change, useStore } from '../core/store'
import { readImage } from '../io'
import { catalog, Icon, nodeAlign, searchIcons, templates } from '../shapes'
import { announce, useUiStore, type LibraryTab } from './actions'
import { useCloudStore } from './cloud'
import { CloudFolderView, CloudPacksSection } from './CloudSection'
import { FilesSection } from './FilesSection'
import { fuzzySearch } from './fuzzy'
import { IconPreview } from './IconPicker'
import { loadOpenCategories, saveOpenCategories } from './panelLayout'
import { ResizeHandle } from './ResizeHandle'

const TABS: { id: LibraryTab; label: string }[] = [
  { id: 'components', label: 'Shapes' },
  { id: 'icons', label: 'Icons' },
  { id: 'templates', label: 'Templates' },
  { id: 'files', label: 'Files' },
]

export function LibraryPanel() {
  const open = useUiStore((s) => s.leftOpen)
  const leftWidth = useUiStore((s) => s.leftWidth)
  const rightOpen = useUiStore((s) => s.rightOpen)
  const rightWidth = useUiStore((s) => s.rightWidth)
  const tab = useUiStore((s) => s.libraryTab)
  const files = useStore((s) => s.doc.files)

  const folder = useCloudStore((s) => s.folder)
  const folderCloud = useCloudStore((s) => s.clouds.find((c) => c.id === s.folder?.id))
  const [query, setQuery] = useState('')
  const [dropActive, setDropActive] = useState(false)
  const panelRef = useRef<HTMLElement>(null)
  const [openCategories, setOpenCategories] = useState(loadOpenCategories)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  const rankedCatalog = useMemo(
    () => fuzzySearch(catalog, query, (c) => [c.label, c.category, ...c.keywords]).map((r) => r.item),
    [query],
  )

  const filteredCatalog = useMemo(() => {
    const groups = new Map<string, CatalogItem[]>()
    for (const item of rankedCatalog) {
      const list = groups.get(item.category) ?? []
      list.push(item)
      groups.set(item.category, list)
    }
    return Array.from(groups.entries())
  }, [rankedCatalog])

  const filteredTemplates = useMemo(
    () => fuzzySearch(templates, query, (t) => [t.label, t.description]).map((r) => r.item),
    [query],
  )

  const customIcons = useMemo(
    () =>
      Object.entries(files)
        .filter(([, f]) => f.mime.startsWith('image/'))
        .map(([id, f]) => ({ id, file: f }))
        .filter(({ file }) => !query.trim() || file.name.toLowerCase().includes(query.trim().toLowerCase())),
    [files, query],
  )

  const builtInIcons = useMemo(() => searchIcons(query, 80), [query])

  if (!open) return null

  // Cloud folders take over the Shapes and Icons tabs.
  const inFolder = folder !== null && (tab === 'components' || tab === 'icons')

  const insertCatalogItem = (item: CatalogItem) => {
    insertAt(item.create(), canvasApi.center())
    announce(`Inserted ${item.label}`)
  }

  const insertCustomIcon = (fileId: string, name: string) => {
    const center = canvasApi.center()
    addElements([{ type: 'image', fileId, x: Math.round(center.x - 40), y: Math.round(center.y - 40), w: 80, h: 80 }])
    announce(`Inserted ${name}`)
  }

  const insertBuiltInIcon = (iconId: string, label: string) => {
    insertAt([{ type: 'node', kind: 'service', text: label, icon: iconId, style: { align: nodeAlign() } }], canvasApi.center())
    announce(`Inserted ${label}`)
  }

  const handleFiles = async (list: FileList | null) => {
    if (!list?.length) return
    let added = 0
    for (const file of Array.from(list)) {
      if (!file.type.startsWith('image/') && !/\.(svg|png|jpe?g|webp|gif)$/i.test(file.name)) {
        announce(`Skipped ${file.name}: not an image`)
        continue
      }
      try {
        const entry = await readImage(file)
        addFile(entry)
        added += 1
      } catch (err) {
        announce(err instanceof Error ? err.message : `Failed to load ${file.name}`)
      }
    }
    if (added > 0) {
      useUiStore.setState({ libraryTab: 'icons' })
      announce(added === 1 ? 'Added custom icon' : `Added ${added} custom icons`)
    }
  }

  const onDrop = (e: DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.files?.length) return
    e.preventDefault()
    setDropActive(false)
    void handleFiles(e.dataTransfer.files)
  }

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const nextIdx = (idx + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length
    useUiStore.setState({ libraryTab: TABS[nextIdx].id })
    tabRefs.current[nextIdx]?.focus()
  }

  return (
    <aside
      ref={panelRef}
      aria-label="Library"
      style={{ width: `${leftWidth}px` }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDropActive(true)
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDropActive(false)
      }}
      onDrop={onDrop}
      className={`relative shrink-0 h-full bg-panel border-r border-line flex flex-col z-10 max-md:!w-[min(280px,85vw)] max-md:absolute max-md:left-0 max-md:top-0 max-md:bottom-0 max-md:z-30 ${
        dropActive ? 'ring-2 ring-inset ring-accent bg-accent-soft/30' : ''
      }`}
    >
      <ResizeHandle
        side="left"
        width={leftWidth}
        otherOpenWidth={rightOpen ? rightWidth : 0}
        panelRef={panelRef}
        onCommit={(next) => useUiStore.setState({ leftWidth: next })}
        label="Resize library panel"
      />
      <div className="@container flex items-center justify-between px-1 pt-1.5 border-b border-line gap-0.5">
        <div role="tablist" aria-label="Library sections" className="flex flex-wrap items-center flex-1 justify-between @[230px]:justify-start @[230px]:gap-0.5 min-w-0">
          {TABS.map((t, i) => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[i] = el
                }}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => useUiStore.setState({ libraryTab: t.id })}
                onKeyDown={(e) => onTabKeyDown(e, i)}
                className={`px-px text-[11px] @[230px]:px-1.5 @[230px]:text-[11.5px] py-1.5 font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${
                  active ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={() => useUiStore.setState({ leftOpen: false })}
          aria-label="Close library panel"
          className="h-6 w-5 @[230px]:w-6 shrink-0 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised mb-1"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {tab !== 'files' && (
        <div className="p-2 border-b border-line">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="library-search"
              name="library-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                inFolder
                  ? `Search ${folder.category ?? folderCloud?.label ?? 'icons'}…`
                  : tab === 'components'
                  ? 'Filter components…'
                  : tab === 'icons'
                    ? 'Search icons…'
                    : 'Filter templates…'
              }
              aria-label={`Search ${tab}`}
              className="w-full h-7 pl-7 pr-2 rounded border border-line bg-raised text-[12px] text-ink placeholder:text-muted outline-none focus:border-accent"
            />
          </div>
        </div>
      )}

      <div role="tabpanel" aria-label={tab} className="@container flex-1 overflow-y-auto scrollbar-stable p-2 space-y-3">
        {tab === 'files' && <FilesSection />}

        {inFolder && (
          <CloudFolderView mode={tab as 'components' | 'icons'} query={query} rootLabel={tab === 'icons' ? 'Icons' : 'Shapes'} />
        )}

        {tab === 'components' && !inFolder && (
          <>
            {rankedCatalog.length === 0 ? (
              <p className="text-[12px] text-muted py-6 text-center">
                {catalog.length === 0 ? 'No components registered.' : `No matches for “${query}”.`}
              </p>
            ) : query.trim() ? (
              <div className="grid grid-cols-1 @[245px]:grid-cols-2 @[380px]:grid-cols-3 gap-1">
                {rankedCatalog.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    draggable
                    onClick={() => insertCatalogItem(item)}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-archboard-item', item.id)
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    title={item.label}
                    aria-label={`Insert ${item.label}`}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-line bg-panel hover:bg-raised hover:border-muted/50 text-left text-[11.5px] leading-tight text-ink min-w-0 cursor-grab active:cursor-grabbing"
                  >
                    <IconPreview id={item.icon} size={15} />
                    <span className="line-clamp-2 break-words min-w-0">{item.label}</span>
                  </button>
                ))}
              </div>
            ) : (
              filteredCatalog.map(([category, items], i) => {
                // Only the first is open until the user says otherwise.
                const expanded = openCategories[category] ?? i === 0
                const Chevron = expanded ? ChevronDown : ChevronRight
                return (
                <section key={category} aria-label={category}>
                  <h3 className="mb-1">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => {
                        const next = { ...openCategories, [category]: !expanded }
                        setOpenCategories(next)
                        saveOpenCategories(next)
                      }}
                      // Enter and Space press the heading; the canvas shortcuts must not take them.
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation()
                      }}
                      className="w-full flex items-center gap-1 px-1 py-0.5 rounded text-left text-[10px] font-semibold uppercase tracking-wider text-muted hover:text-ink hover:bg-raised"
                    >
                      <Chevron className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="flex-1 min-w-0 truncate">{category}</span>
                      <span className="font-normal tabular-nums">{items.length}</span>
                    </button>
                  </h3>
                  {expanded && <div className="grid grid-cols-1 @[245px]:grid-cols-2 @[380px]:grid-cols-3 gap-1">
                    {items.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        draggable
                        onClick={() => insertCatalogItem(item)}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-archboard-item', item.id)
                          e.dataTransfer.effectAllowed = 'copy'
                        }}
                        title={item.label}
                        aria-label={`Insert ${item.label}`}
                        className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-line bg-panel hover:bg-raised hover:border-muted/50 text-left text-[11.5px] leading-tight text-ink min-w-0 cursor-grab active:cursor-grabbing"
                      >
                        <IconPreview id={item.icon} size={15} />
                        <span className="line-clamp-2 break-words min-w-0">{item.label}</span>
                      </button>
                    ))}
                  </div>}
                </section>
                )
              })
            )}
            <CloudPacksSection mode="components" query={query} />
          </>
        )}

        {tab === 'icons' && !inFolder && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">Custom icons</span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-6 px-2 rounded border border-line bg-raised hover:border-muted/50 text-[11px] text-ink flex items-center gap-1"
              >
                <Upload className="w-3 h-3" />
                <span>Add</span>
              </button>
            </div>

            {customIcons.length === 0 ? (
              <p className="text-[11px] text-muted border border-dashed border-line rounded p-3 text-center">
                Drop SVG or image files here to use as canvas images or node icons.
              </p>
            ) : (
              <div className="grid grid-cols-3 @[215px]:grid-cols-4 @[320px]:grid-cols-6 gap-1">
                {customIcons.map(({ id, file }) => (
                  <div key={id} className="group relative">
                    <button
                      type="button"
                      onClick={() => insertCustomIcon(id, file.name)}
                      title={`Insert ${file.name}`}
                      aria-label={`Insert custom icon ${file.name}`}
                      className="w-full aspect-square flex flex-col items-center justify-center p-1 rounded border border-line bg-panel hover:bg-raised"
                    >
                      <img src={file.dataUrl} alt="" className="w-6 h-6 object-contain" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      title={`Remove ${file.name}`}
                      onClick={() => {
                        change((s) => {
                          const nextFiles = { ...s.files }
                          delete nextFiles[id]
                          return { files: nextFiles }
                        })
                      }}
                      className="absolute top-0.5 right-0.5 hidden group-hover:flex focus:flex h-4 w-4 items-center justify-center rounded bg-panel border border-line text-muted hover:text-danger"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <section aria-label="Built-in icons">
              <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted mb-1">Built-in</h3>
              {builtInIcons.length === 0 ? (
                <p className="text-[11px] text-muted py-4 text-center">No icons match “{query}”.</p>
              ) : (
                <div className="grid grid-cols-4 @[215px]:grid-cols-5 @[320px]:grid-cols-7 gap-1">
                  {builtInIcons.map((ic) => (
                    <button
                      key={ic.id}
                      type="button"
                      onClick={() => insertBuiltInIcon(ic.id, ic.label)}
                      title={ic.label}
                      aria-label={`Insert ${ic.label} icon`}
                      className="aspect-square flex items-center justify-center rounded border border-transparent hover:border-line hover:bg-raised text-ink"
                    >
                      <Icon id={ic.id} size={16} color="currentColor" />
                    </button>
                  ))}
                </div>
              )}
            </section>
            <CloudPacksSection mode="icons" query={query} />
          </div>
        )}

        {tab === 'templates' && (
          <div className="space-y-1.5">
            {filteredTemplates.length === 0 ? (
              <p className="text-[12px] text-muted py-6 text-center">
                {templates.length === 0 ? 'No templates available.' : `No matches for “${query}”.`}
              </p>
            ) : (
              filteredTemplates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    insertAt(tpl.create(), canvasApi.center())
                    announce(`Inserted template ${tpl.label}`)
                  }}
                  className="w-full text-left p-2 rounded border border-line bg-panel hover:bg-raised hover:border-muted/50 flex flex-col gap-0.5"
                >
                  <span className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
                    <LayoutTemplate className="w-3.5 h-3.5 text-muted shrink-0" />
                    <span className="truncate">{tpl.label}</span>
                  </span>
                  <span className="text-[11px] text-muted line-clamp-2">{tpl.description}</span>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.svg"
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files)
          e.target.value = ''
        }}
      />
    </aside>
  )
}
