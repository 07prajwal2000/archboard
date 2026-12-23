import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Copy, Download, Upload, X } from 'lucide-react'
import { resolveConflict, useFileLink, type ConflictResolution } from '../io'
import { announce, useUiStore } from './actions'
import { Dialog } from './Dialog'

export function ConflictDialog() {
  const link = useFileLink()
  const dismissed = useUiStore((s) => s.conflictDismissed)
  const [busy, setBusy] = useState<ConflictResolution | null>(null)
  const [error, setError] = useState('')
  const safeBtnRef = useRef<HTMLButtonElement>(null)

  const open = link.status === 'conflict' && !dismissed

  // Re-arm dialog if a fresh conflict occurs after user dismissed a previous one.
  useEffect(() => {
    if (link.status !== 'conflict' && dismissed) {
      useUiStore.setState({ conflictDismissed: false })
    }
  }, [link.status, dismissed])

  useEffect(() => {
    if (open) {
      setError('')
      setBusy(null)
      queueMicrotask(() => safeBtnRef.current?.focus())
    }
  }, [open])

  const close = () => {
    if (busy) return
    useUiStore.setState({ conflictDismissed: true })
  }

  const choose = async (choice: ConflictResolution) => {
    setBusy(choice)
    setError('')
    try {
      await resolveConflict(choice)
      useUiStore.setState({ conflictDismissed: false })
      announce(
        choice === 'keep'
          ? 'Saved your version over the disk file'
          : choice === 'load'
            ? 'Loaded the newer file from disk'
            : 'Saved a copy without overwriting either version',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve conflict')
    } finally {
      setBusy(null)
    }
  }

  const modifiedLabel = link.diskModified ? new Date(link.diskModified).toLocaleString() : null

  return (
    <Dialog
      open={open}
      onClose={close}
      label="File conflict"
      className="w-[min(480px,calc(100vw-24px))]"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-line">
        <h2 className="text-[14px] font-semibold text-ink flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-danger shrink-0" />
          <span>File changed on disk</span>
        </h2>
        <button
          type="button"
          onClick={close}
          disabled={busy !== null}
          aria-label="Decide later"
          className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised disabled:opacity-40"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3 text-[12px]">
        <p className="text-ink">
          <span className="font-mono font-medium">{link.name ?? 'This file'}</span> was modified outside Archboard
          {modifiedLabel ? ` (${modifiedLabel})` : ''} while you have unsaved edits. Disk autosave is paused so no work is lost.
        </p>

        <div className="space-y-2">
          <button
            ref={safeBtnRef}
            type="button"
            disabled={busy !== null}
            onClick={() => void choose('copy')}
            className="w-full text-left p-2.5 rounded border border-accent/50 bg-accent-soft/50 hover:bg-accent-soft flex items-start gap-2.5 disabled:opacity-50"
          >
            <Copy className="w-4 h-4 text-accent mt-0.5 shrink-0" />
            <span className="space-y-0.5">
              <span className="block font-medium text-ink">
                {busy === 'copy' ? 'Saving copy…' : 'Save a copy'}
              </span>
              <span className="block text-[11px] text-muted">
                Saves your current canvas as a separate copy. Overwrites nothing.
              </span>
            </span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void choose('load')}
            className="w-full text-left p-2.5 rounded border border-line bg-panel hover:bg-raised flex items-start gap-2.5 disabled:opacity-50"
          >
            <Download className="w-4 h-4 text-muted mt-0.5 shrink-0" />
            <span className="space-y-0.5">
              <span className="block font-medium text-ink">
                {busy === 'load' ? 'Loading from disk…' : 'Load theirs'}
              </span>
              <span className="block text-[11px] text-muted">
                Replaces your current canvas with the file on disk. Overwrites your unsaved edits.
              </span>
            </span>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void choose('keep')}
            className="w-full text-left p-2.5 rounded border border-line bg-panel hover:bg-raised flex items-start gap-2.5 disabled:opacity-50"
          >
            <Upload className="w-4 h-4 text-danger mt-0.5 shrink-0" />
            <span className="space-y-0.5">
              <span className="block font-medium text-ink">
                {busy === 'keep' ? 'Overwriting disk file…' : 'Keep mine'}
              </span>
              <span className="block text-[11px] text-muted">
                Writes your current canvas to disk. Overwrites the newer file on disk.
              </span>
            </span>
          </button>
        </div>

        {error && (
          <p role="alert" className="text-[11px] text-danger">
            {error}
          </p>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={close}
            disabled={busy !== null}
            className="h-7 px-3 rounded border border-line bg-panel text-[12px] text-ink hover:bg-raised disabled:opacity-40"
          >
            Decide later
          </button>
        </div>
      </div>
    </Dialog>
  )
}
