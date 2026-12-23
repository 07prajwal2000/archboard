import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, ChevronDown, ChevronRight, Loader2, Search, X } from 'lucide-react'
import { useStore } from '../core/store'
import { Icon, searchIcons } from '../shapes'
import {
  cloudIconDataUrl,
  ensureCloudIconFileId,
  ensureCloudModule,
  filterCloudIcons,
  requestCloudPack,
  useCloudStore,
  type CloudId,
} from './cloud'
import { showAnchoredPopover } from './popover'

export function IconPreview({ id, size = 16 }: { id: string | null; size?: number }) {
  const files = useStore((s) => s.doc.files)
  if (!id) return <Box style={{ width: size, height: size }} className="text-muted shrink-0" />
  if (id.startsWith('file:')) {
    const file = files[id.slice(5)]
    if (file) {
      return (
        <img
          src={file.dataUrl}
          alt=""
          width={size}
          height={size}
          className="object-contain shrink-0"
          style={{ width: size, height: size }}
        />
      )
    }
  }
  return (
    <span className="inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <Icon id={id} size={size} color="currentColor" />
    </span>
  )
}

interface IconPickerProps {
  value: string | null | 'mixed'
  onChange: (next: string | null) => void
}

export function IconPicker({ value, onChange }: IconPickerProps) {
  const files = useStore((s) => s.doc.files)
  const clouds = useCloudStore((s) => s.clouds)
  const packs = useCloudStore((s) => s.packs)
  const cloudStatus = useCloudStore((s) => s.status)

  const [query, setQuery] = useState('')
  const [expandedClouds, setExpandedClouds] = useState<Partial<Record<CloudId, boolean>>>({})
  const btnRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void ensureCloudModule()
  }, [])

  const customIcons = useMemo(
    () =>
      Object.entries(files)
        .filter(([, f]) => f.mime.startsWith('image/'))
        .map(([id, f]) => ({ id: `file:${id}`, label: f.name, dataUrl: f.dataUrl }))
        .filter((c) => !query.trim() || c.label.toLowerCase().includes(query.trim().toLowerCase())),
    [files, query],
  )

  const builtIn = useMemo(() => searchIcons(query, 60), [query])

  const openPicker = () => {
    showAnchoredPopover(popRef.current, btnRef.current, { align: 'right' })
    queueMicrotask(() => inputRef.current?.focus())
  }

  const pick = (next: string | null) => {
    onChange(next)
    popRef.current?.hidePopover()
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={openPicker}
        aria-haspopup="dialog"
        aria-label="Choose node icon"
        className="h-7 w-full px-2 flex items-center gap-2 rounded border border-line bg-raised hover:border-muted/60 text-ink text-[12px] text-left"
      >
        {value === 'mixed' ? (
          <span className="text-muted truncate flex-1">Mixed</span>
        ) : value ? (
          <>
            <IconPreview id={value} size={14} />
            <span className="truncate flex-1 font-mono text-[11px]">{value}</span>
          </>
        ) : (
          <span className="text-muted truncate flex-1">Default</span>
        )}
      </button>

      <div
        ref={popRef}
        popover="auto"
        role="dialog"
        aria-label="Icon picker"
        className="w-72 bg-panel border border-line rounded-md p-2 text-ink text-[12px]"
      >
        <div className="flex items-center gap-1.5 mb-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-muted absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              id="icon-picker-search"
              name="icon-picker-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search icons…"
              aria-label="Search icons"
              className="w-full h-7 pl-7 pr-2 rounded border border-line bg-raised text-[12px] text-ink placeholder:text-muted outline-none focus:border-accent"
            />
          </div>
          <button
            type="button"
            onClick={() => pick(null)}
            title="Use default icon"
            aria-label="Use default icon"
            className="h-7 px-2 rounded border border-line hover:bg-raised text-[11px] text-muted hover:text-ink shrink-0 flex items-center gap-1"
          >
            <X className="w-3 h-3" />
            <span>Reset</span>
          </button>
        </div>

        <div className="max-h-60 overflow-y-auto space-y-2 pr-0.5">
          {customIcons.length > 0 && (
            <div>
              <div className="text-[10px] font-medium uppercase tracking-wide text-muted mb-1">Custom</div>
              <div className="grid grid-cols-6 gap-1">
                {customIcons.map((ic) => (
                  <button
                    key={ic.id}
                    type="button"
                    title={ic.label}
                    aria-label={ic.label}
                    onClick={() => pick(ic.id)}
                    className={`h-8 flex items-center justify-center rounded border hover:bg-raised ${
                      value === ic.id ? 'border-accent bg-accent-soft' : 'border-transparent'
                    }`}
                  >
                    <img src={ic.dataUrl} alt="" className="w-4 h-4 object-contain" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="text-[10px] font-medium uppercase tracking-wide text-muted mb-1">Built-in</div>
            {builtIn.length === 0 ? (
              <p className="text-[11px] text-muted py-3 text-center">No icons match “{query}”</p>
            ) : (
              <div className="grid grid-cols-6 gap-1">
                {builtIn.map((ic) => (
                  <button
                    key={ic.id}
                    type="button"
                    title={ic.label}
                    aria-label={ic.label}
                    onClick={() => pick(ic.id)}
                    className={`h-8 flex items-center justify-center rounded border hover:bg-raised ${
                      value === ic.id ? 'border-accent bg-accent-soft text-accent' : 'border-transparent text-ink'
                    }`}
                  >
                    <Icon id={ic.id} size={16} color="currentColor" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {clouds.length > 0 && (
            <div className="pt-1 border-t border-line space-y-1">
              <div className="text-[10px] font-medium uppercase tracking-wide text-muted">Cloud</div>
              {clouds.map((meta) => {
                const pack = packs[meta.id]
                const st = cloudStatus[meta.id] ?? 'idle'
                const isOpen = Boolean(expandedClouds[meta.id]) || (Boolean(query.trim()) && st === 'loaded')
                const matches = pack ? filterCloudIcons(pack, query).slice(0, 48) : []
                return (
                  <div key={meta.id} className="space-y-1">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => {
                        setExpandedClouds((prev) => {
                          const next = !prev[meta.id]
                          if (next && !pack && st !== 'loading') void requestCloudPack(meta.id)
                          return { ...prev, [meta.id]: next }
                        })
                      }}
                      className="w-full flex items-center gap-1 px-1 py-1 rounded hover:bg-raised text-[11px] font-medium text-ink text-left"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-3 h-3 text-muted shrink-0" />
                      ) : (
                        <ChevronRight className="w-3 h-3 text-muted shrink-0" />
                      )}
                      <span className="flex-1 truncate">{meta.label}</span>
                      <span className="font-mono text-[10px] text-muted">{meta.count}</span>
                    </button>
                    {isOpen && st === 'loading' && (
                      <div className="flex items-center gap-1 px-2 py-1 text-[11px] text-muted">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Loading…</span>
                      </div>
                    )}
                    {isOpen && st === 'loaded' && (
                      matches.length === 0 ? (
                        <p className="text-[11px] text-muted px-2 py-1">No matches.</p>
                      ) : (
                        <div className="grid grid-cols-6 gap-1">
                          {matches.map((ic) => (
                            <button
                              key={ic.id}
                              type="button"
                              title={ic.label}
                              aria-label={ic.label}
                              onClick={() => pick(ensureCloudIconFileId(ic))}
                              className="h-8 flex items-center justify-center rounded border border-transparent hover:border-line hover:bg-raised"
                            >
                              <img
                                src={cloudIconDataUrl(ic)}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="w-4 h-4 object-contain"
                              />
                            </button>
                          ))}
                        </div>
                      )
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}
