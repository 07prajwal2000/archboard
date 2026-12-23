import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Globe, Loader2, X } from 'lucide-react'
import { openFromUrl } from '../io'
import { announce, useUiStore } from './actions'
import { Dialog } from './Dialog'

export function OpenUrlDialog() {
  const open = useUiStore((s) => s.openUrlOpen)
  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const close = () => {
    if (loading) return
    useUiStore.setState({ openUrlOpen: false })
  }

  useEffect(() => {
    if (!open) return
    setUrl('')
    setError('')
    setLoading(false)
    queueMicrotask(() => inputRef.current?.focus())
  }, [open])

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = url.trim()
    if (!trimmed) {
      setError('Enter an HTTPS URL.')
      return
    }
    setLoading(true)
    setError('')
    try {
      await openFromUrl(trimmed)
      useUiStore.setState({ openUrlOpen: false })
      announce('Loaded canvas from URL')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load URL')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      label="Open from URL"
      className="w-[min(480px,calc(100vw-24px))]"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-line">
        <h2 className="text-[14px] font-semibold text-ink flex items-center gap-2">
          <Globe className="w-4 h-4 text-muted" />
          <span>Open from URL</span>
        </h2>
        <button
          type="button"
          onClick={close}
          disabled={loading}
          aria-label="Close open from URL dialog"
          className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised disabled:opacity-40"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={(e) => void onSubmit(e)} className="p-4 space-y-3">
        <label className="block space-y-1.5">
          <span className="text-[12px] text-muted">
            Paste an HTTPS link to a `.archboard.json`, `.archb`, or GitHub file.
          </span>
          <input
            ref={inputRef}
            id="open-url-input"
            name="open-url"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://github.com/org/repo/blob/main/diagram.archboard.json"
            disabled={loading}
            className="w-full h-8 px-2.5 rounded border border-line bg-raised text-[12px] text-ink placeholder:text-muted outline-none focus:border-accent disabled:opacity-60"
          />
        </label>

        {error && (
          <p role="alert" className="text-[12px] text-danger">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={close}
            disabled={loading}
            className="h-7 px-3 rounded border border-line bg-panel text-[12px] text-ink hover:bg-raised disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || !url.trim()}
            className="h-7 px-3 rounded bg-accent text-panel text-[12px] font-medium flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50"
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{loading ? 'Loading…' : 'Open'}</span>
          </button>
        </div>
      </form>
    </Dialog>
  )
}
