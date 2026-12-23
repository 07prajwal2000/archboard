import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { change, useStore } from '../core/store'
import { createDoc, deleteDoc, duplicateDoc, listDocs, openDoc, renameDoc, type DocMeta } from '../io'
import { announce, useUiStore } from './actions'
import { Dialog } from './Dialog'
import { fuzzySearch } from './fuzzy'

function formatRelative(ts: number): string {
  const diff = Math.max(0, Date.now() - ts)
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days < 30) return `${days}d ago`
  return new Date(ts).toLocaleDateString()
}

export function CanvasManager() {
  const open = useUiStore((s) => s.managerOpen)
  const currentId = useStore((s) => s.doc.id)
  const currentName = useStore((s) => s.doc.name)
  const currentCount = useStore((s) => s.doc.elements.length)
  const currentUpdated = useStore((s) => s.doc.updatedAt)

  const [docs, setDocs] = useState<DocMeta[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [error, setError] = useState('')

  const searchRef = useRef<HTMLInputElement>(null)
  const renameRef = useRef<HTMLInputElement>(null)

  const close = () => {
    setConfirmDeleteId(null)
    setRenamingId(null)
    useUiStore.setState({ managerOpen: false })
  }

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const list = await listDocs()
      setDocs(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load canvases')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setQuery('')
    setConfirmDeleteId(null)
    setRenamingId(null)
    void refresh()
    queueMicrotask(() => searchRef.current?.focus())
  }, [open, refresh])

  useEffect(() => {
    if (renamingId) {
      renameRef.current?.focus()
      renameRef.current?.select()
    }
  }, [renamingId])

  // Always include the active doc even if storage hasn't flushed or io is still a stub.
  const mergedDocs = useMemo<DocMeta[]>(() => {
    const byId = new Map<string, DocMeta>()
    for (const d of docs) byId.set(d.id, d)
    if (!byId.has(currentId)) {
      byId.set(currentId, {
        id: currentId,
        name: currentName,
        createdAt: currentUpdated,
        updatedAt: currentUpdated,
        count: currentCount,
      })
    } else {
      const existing = byId.get(currentId)!
      byId.set(currentId, {
        ...existing,
        name: currentName,
        count: currentCount,
        updatedAt: Math.max(existing.updatedAt, currentUpdated),
      })
    }
    return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt)
  }, [docs, currentId, currentName, currentCount, currentUpdated])

  const filtered = useMemo(
    () => fuzzySearch(mergedDocs, query, (d) => d.name).map((r) => r.item),
    [mergedDocs, query],
  )

  const handleCreate = async () => {
    try {
      await createDoc()
      await refresh()
      announce('Created new canvas')
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create canvas')
    }
  }

  const handleOpen = async (id: string) => {
    if (id === currentId) {
      close()
      return
    }
    try {
      await openDoc(id)
      close()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open canvas')
    }
  }

  const commitRename = async (id: string) => {
    const next = draftName.trim()
    setRenamingId(null)
    if (!next) return
    try {
      if (id === currentId) {
        change(() => ({ name: next }))
      }
      await renameDoc(id, next)
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename canvas')
    }
  }

  const handleDuplicate = async (id: string) => {
    try {
      await duplicateDoc(id)
      await refresh()
      announce('Duplicated canvas')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate canvas')
    }
  }

  const handleDelete = async (id: string) => {
    setConfirmDeleteId(null)
    try {
      await deleteDoc(id)
      await refresh()
      announce('Deleted canvas')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete canvas')
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      label="Manage canvases"
      className="w-[min(600px,calc(100vw-24px))] max-h-[80vh]"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-line shrink-0">
        <h2 className="text-[14px] font-semibold text-ink">Canvases</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCreate()}
            className="h-7 px-2.5 rounded bg-accent text-panel text-[12px] font-medium flex items-center gap-1 hover:opacity-90"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
          <button
            type="button"
            onClick={close}
            aria-label="Close canvas manager"
            className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="px-4 py-2 border-b border-line shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search canvases…"
            aria-label="Search canvases"
            className="w-full h-8 pl-8 pr-2 rounded border border-line bg-raised text-[12px] text-ink placeholder:text-muted outline-none focus:border-accent"
          />
        </div>
        {error && (
          <p role="alert" className="mt-2 text-[11px] text-danger">
            {error}
          </p>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loading && mergedDocs.length === 0 ? (
          <p className="py-8 text-center text-[12px] text-muted">Loading canvases…</p>
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-[12px] text-muted">No canvases match “{query}”.</p>
        ) : (
          filtered.map((d) => {
            const isActive = d.id === currentId
            const isRenaming = renamingId === d.id
            const isConfirming = confirmDeleteId === d.id

            return (
              <div
                key={d.id}
                className={`flex items-center gap-2 px-2.5 py-2 rounded border transition-colors ${
                  isActive ? 'bg-accent-soft/60 border-accent/40' : 'border-transparent hover:bg-raised'
                }`}
              >
                {isRenaming ? (
                  <div className="flex-1 flex items-center gap-1 min-w-0">
                    <input
                      ref={renameRef}
                      type="text"
                      value={draftName}
                      aria-label="New canvas name"
                      onChange={(e) => setDraftName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitRename(d.id)
                        if (e.key === 'Escape') {
                          e.stopPropagation()
                          setRenamingId(null)
                        }
                      }}
                      className="flex-1 h-7 px-2 rounded border border-accent bg-panel text-[12px] text-ink outline-none min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() => void commitRename(d.id)}
                      aria-label="Save name"
                      className="h-7 w-7 flex items-center justify-center rounded bg-raised text-ink hover:text-accent"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleOpen(d.id)}
                    className="flex-1 min-w-0 text-left flex flex-col gap-0.5"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-[13px] font-medium text-ink truncate">{d.name}</span>
                      {isActive && (
                        <span className="text-[10px] font-medium px-1.5 py-px rounded bg-accent-soft text-accent shrink-0">
                          Open
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-muted">
                      {d.count} element{d.count === 1 ? '' : 's'} · {formatRelative(d.updatedAt)}
                    </span>
                  </button>
                )}

                {!isRenaming && (
                  <div className="flex items-center gap-1 shrink-0">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDelete(d.id)}
                          className="h-6 px-2 rounded bg-danger text-panel text-[11px] font-medium hover:opacity-90"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-6 px-2 rounded border border-line bg-panel text-ink text-[11px] hover:bg-raised"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftName(d.name)
                            setRenamingId(d.id)
                            setConfirmDeleteId(null)
                          }}
                          aria-label={`Rename ${d.name}`}
                          title="Rename"
                          className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-panel"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(d.id)}
                          aria-label={`Duplicate ${d.name}`}
                          title="Duplicate"
                          className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-panel"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(d.id)}
                          aria-label={`Delete ${d.name}`}
                          title="Delete"
                          className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-danger hover:bg-panel"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>
    </Dialog>
  )
}
