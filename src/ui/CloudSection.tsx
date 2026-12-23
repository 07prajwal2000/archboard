import { Fragment, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { ChevronRight, ExternalLink, Folder, Loader2, RotateCcw, Search } from 'lucide-react'
import { canvasApi } from '../canvas'
import { announce } from './actions'
import {
  cloudDisplayName,
  cloudIconDataUrl,
  ensureCloudModule,
  filterCloudIcons,
  groupCloudByCategory,
  insertCloudIconAt,
  openCloudFolder,
  requestCloudPack,
  useCloudStore,
  type CloudIcon,
  type CloudId,
} from './cloud'

type Mode = 'components' | 'icons'

/** Matches per provider shown at the panel's top level; the rest are one click away, inside the folder. */
const PREVIEW = 6

const rowClass =
  'w-full flex items-center gap-1.5 px-1.5 py-1.5 rounded hover:bg-raised text-[12px] text-ink text-left'

function FolderRow({ label, count, search, onClick }: { label: string; count: number; search?: boolean; onClick: () => void }) {
  const Lead = search ? Search : Folder
  return (
    <button type="button" onClick={onClick} className={rowClass}>
      <Lead className="w-3.5 h-3.5 text-muted shrink-0" />
      <span className="flex-1 min-w-0 break-words leading-tight">{label}</span>
      <span className="font-mono text-[10px] text-muted tabular-nums shrink-0">{count}</span>
      <ChevronRight className="w-3.5 h-3.5 text-muted shrink-0" />
    </button>
  )
}

/** The browser says when it stops skipping a card, a little before it scrolls into view. Without that, every image is set at once. */
const REPORTS_SKIPPING = 'ContentVisibilityAutoStateChangeEvent' in globalThis

/** Lists run to several hundred cards. Those out of view cost no layout, paint or image, but stay reachable by Tab and find in page. */
function IconGrid({ cloudId, icons, mode }: { cloudId: CloudId; icons: CloudIcon[]; mode: Mode }) {
  const compact = mode === 'icons'
  const grid = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = grid.current
    const show = (e: Event) => {
      const card = e.target as HTMLElement, img = card.querySelector('img')
      if ((e as ContentVisibilityAutoStateChangeEvent).skipped || !img || img.src) return
      const icon = icons.find((i) => i.id === card.dataset.icon)
      if (icon) img.src = cloudIconDataUrl(icon)
    }
    el?.addEventListener('contentvisibilityautostatechange', show)
    return () => el?.removeEventListener('contentvisibilityautostatechange', show)
  }, [icons])
  return (
    <div
      ref={grid}
      className={
        compact
          ? 'grid grid-cols-4 @[215px]:grid-cols-5 @[320px]:grid-cols-7 gap-1'
          : 'grid grid-cols-1 @[245px]:grid-cols-2 @[380px]:grid-cols-3 gap-1'
      }
    >
      {icons.map((icon) => (
        <button
          key={icon.id}
          data-icon={icon.id}
          type="button"
          draggable
          onClick={() => {
            insertCloudIconAt(icon, canvasApi.center())
            announce(`Inserted ${cloudDisplayName(icon)}`)
          }}
          onDragStart={(e) => {
            e.dataTransfer.setData('application/x-archboard-item', `cloud:${cloudId}:${icon.id}`)
            e.dataTransfer.setData('application/x-archboard-cloud', JSON.stringify({ cloudId, iconId: icon.id }))
            e.dataTransfer.effectAllowed = 'copy'
          }}
          title={icon.label}
          aria-label={`Insert ${icon.label}`}
          className={
            compact
              ? '[content-visibility:auto] aspect-square flex items-center justify-center p-1 rounded border border-transparent hover:border-line hover:bg-raised cursor-grab active:cursor-grabbing'
              : '[content-visibility:auto] [contain-intrinsic-size:auto_36px] flex items-center gap-1.5 px-2 py-1.5 rounded border border-line bg-panel hover:bg-raised hover:border-muted/50 text-left text-[11.5px] leading-tight text-ink min-w-0 cursor-grab active:cursor-grabbing'
          }
        >
          <img
            src={REPORTS_SKIPPING ? undefined : cloudIconDataUrl(icon)}
            alt=""
            decoding="async"
            width={20}
            height={20}
            className="w-5 h-5 object-contain shrink-0 pointer-events-none"
          />
          {!compact && <span className="break-words min-w-0">{cloudDisplayName(icon)}</span>}
        </button>
      ))}
    </div>
  )
}

/** Top level of the library panel: one folder per provider, plus the best matches while filtering. */
export function CloudPacksSection({ mode, query }: { mode: Mode; query: string }) {
  const clouds = useCloudStore((s) => s.clouds)
  const packs = useCloudStore((s) => s.packs)

  useEffect(() => {
    void ensureCloudModule()
  }, [])

  if (clouds.length === 0) return null
  const trimmed = query.trim()

  return (
    <section aria-label="Cloud icon packs" className="space-y-1 pt-2 border-t border-line">
      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted px-1 mb-1">Cloud Providers</h3>
      {clouds.map((meta) => {
        const pack = packs[meta.id]
        const open = () => openCloudFolder(meta.id)
        if (!trimmed) return <FolderRow key={meta.id} label={meta.label} count={meta.count} onClick={open} />
        if (!pack) {
          return <FolderRow key={meta.id} search label={`Search ${meta.label} icons`} count={meta.count} onClick={open} />
        }
        const matches = filterCloudIcons(pack, trimmed)
        if (matches.length === 0) return null
        return (
          <Fragment key={meta.id}>
            <FolderRow label={meta.label} count={matches.length} onClick={open} />
            <IconGrid cloudId={meta.id} icons={matches.slice(0, PREVIEW)} mode={mode} />
          </Fragment>
        )
      })}
    </section>
  )
}

/** The panel while it is inside a provider folder, or inside one of that provider's categories. */
export function CloudFolderView({ mode, query, rootLabel }: { mode: Mode; query: string; rootLabel: string }) {
  const folder = useCloudStore((s) => s.folder)
  const meta = useCloudStore((s) => s.clouds.find((c) => c.id === s.folder?.id))
  const pack = useCloudStore((s) => (s.folder ? s.packs[s.folder.id] : undefined))
  const status = useCloudStore((s) => (s.folder ? s.status[s.folder.id] : undefined))
  const error = useCloudStore((s) => (s.folder ? s.errors[s.folder.id] : undefined))
  const currentRef = useRef<HTMLButtonElement>(null)
  const category = folder?.category ?? null

  const categories = useMemo(() => groupCloudByCategory(pack ?? []), [pack])
  const scope = useMemo(
    () => (category === null ? (pack ?? []) : (pack ?? []).filter((i) => i.category === category)),
    [pack, category],
  )

  // The button that brought us here is gone: keep keyboard users in the panel, at the top of the new list.
  useEffect(() => {
    currentRef.current?.focus({ preventScroll: true })
    currentRef.current?.closest('[role=tabpanel]')?.scrollTo(0, 0)
  }, [folder?.id, category])

  if (!folder || !meta) return null

  const trimmed = query.trim()
  const shown = trimmed ? filterCloudIcons(scope, trimmed) : scope
  const crumbs = [
    { label: rootLabel, go: () => useCloudStore.setState({ folder: null }) },
    { label: meta.label, go: () => openCloudFolder(meta.id) },
    ...(category === null ? [] : [{ label: category, go: () => {} }]),
  ]

  return (
    <div className="space-y-2">
      <nav aria-label="Breadcrumb" className="sticky -top-2 z-10 -mx-2 -mt-2 px-2 py-1.5 bg-panel border-b border-line">
        <ol className="flex flex-wrap items-center gap-0.5 text-[11.5px]">
          {crumbs.map((c, i) => {
            const current = i === crumbs.length - 1
            return (
              <li key={c.label + i} className="flex items-center gap-0.5 min-w-0">
                {i > 0 && <ChevronRight className="w-3 h-3 text-muted shrink-0" aria-hidden="true" />}
                <button
                  ref={current ? currentRef : undefined}
                  type="button"
                  aria-current={current ? 'page' : undefined}
                  onClick={current ? undefined : c.go}
                  className={`px-1 py-0.5 rounded text-left break-words ${
                    current ? 'text-ink font-medium' : 'text-muted hover:text-ink hover:bg-raised'
                  }`}
                >
                  {c.label}
                </button>
              </li>
            )
          })}
        </ol>
      </nav>

      {status === 'loading' && (
        <div className="flex items-center gap-1.5 px-1.5 py-2 text-[11px] text-muted" role="status">
          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          <span>Loading {meta.label} icons…</span>
        </div>
      )}

      {status === 'error' && (
        <div className="px-2 py-2 rounded border border-danger/40 bg-panel text-[11px] space-y-1.5" role="alert">
          <p className="text-danger">{error ?? `Failed to load ${meta.label} icons.`}</p>
          <button
            type="button"
            onClick={() => void requestCloudPack(meta.id)}
            className="h-6 px-2 rounded border border-line bg-raised text-ink hover:border-muted/60 inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {pack && (
        <>
          {trimmed && shown.length === 0 ? (
            <p className="text-[11px] text-muted px-1 py-2">No matches for “{trimmed}”.</p>
          ) : trimmed || category !== null ? (
            <IconGrid cloudId={meta.id} icons={shown} mode={mode} />
          ) : (
            <div>
              {categories.map(([name, list]) => (
                <FolderRow key={name} label={name} count={list.length} onClick={() => openCloudFolder(meta.id, name)} />
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 px-1 pt-1 text-[10px] text-muted">
            {([['Source', meta.source], ['Terms', meta.terms]] as const).map(([label, href]) => (
              <a
                key={label}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 hover:text-ink underline decoration-line"
              >
                <span>{label}</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
