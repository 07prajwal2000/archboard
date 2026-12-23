import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { AlertTriangle, Check, Copy, Download, Upload, X } from 'lucide-react'
import { canvasApi } from '../canvas'
import { insertAt } from '../core/commands'
import { useStore } from '../core/store'
import type { Element } from '../core/types'
import {
  elementsToOpenApi,
  elementsToSqlWithWarnings,
  openApiToElements,
  sqlToElements,
  type ImportResult,
  type Warning,
} from '../interchange'
import { announce, useUiStore, type InterchangeMode } from './actions'
import { Dialog } from './Dialog'

const TITLES: Record<InterchangeMode, string> = {
  'import-sql': 'Import SQL DDL',
  'import-openapi': 'Import OpenAPI JSON',
  'export-sql': 'Export SQL DDL',
  'export-openapi': 'Export OpenAPI JSON',
}

export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'archboard'
}

export function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function selectExportScope(elements: Element[], selectionIds: string[], kind: 'sql' | 'openapi') {
  const selSet = new Set(selectionIds)
  const selected = elements.filter((e) => selSet.has(e.id))
  const targetType = kind === 'sql' ? 'table' : 'api'
  const selectedTargets = selected.filter((e) => e.type === targetType)

  if (selectedTargets.length > 0) {
    if (kind === 'sql') {
      const tableIds = new Set(selectedTargets.map((t) => t.id))
      const linkedArrows = elements.filter(
        (e) =>
          (e.type === 'arrow' || e.type === 'line') &&
          e.start &&
          e.end &&
          tableIds.has(e.start.elementId) &&
          tableIds.has(e.end.elementId),
      )
      return {
        scope: 'selection' as const,
        count: selectedTargets.length,
        elements: [...selectedTargets, ...linkedArrows],
      }
    }
    return {
      scope: 'selection' as const,
      count: selectedTargets.length,
      elements: selectedTargets,
    }
  }

  const allTargets = elements.filter((e) => e.type === targetType)
  return {
    scope: 'canvas' as const,
    count: allTargets.length,
    elements,
  }
}

export function InterchangeDialog() {
  const mode = useUiStore((s) => s.interchangeMode)
  const open = mode !== null

  return (
    <Dialog
      open={open}
      onClose={() => useUiStore.setState({ interchangeMode: null })}
      label={mode ? TITLES[mode] : 'Import / Export'}
      className="w-[min(720px,calc(100vw-24px))] max-h-[85vh]"
    >
      {mode === 'import-sql' || mode === 'import-openapi' ? (
        <ImportView mode={mode} onClose={() => useUiStore.setState({ interchangeMode: null })} />
      ) : mode === 'export-sql' || mode === 'export-openapi' ? (
        <ExportView mode={mode} onClose={() => useUiStore.setState({ interchangeMode: null })} />
      ) : null}
    </Dialog>
  )
}

function WarningList({ warnings }: { warnings: Warning[] }) {
  if (warnings.length === 0) return null
  return (
    <div className="border border-line rounded bg-raised/60 max-h-32 overflow-y-auto p-2 space-y-1">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink">
        <AlertTriangle className="w-3.5 h-3.5 text-muted shrink-0" />
        <span>
          {warnings.length} warning{warnings.length === 1 ? '' : 's'}
        </span>
      </div>
      <ul className="space-y-0.5 text-[11px] text-muted">
        {warnings.map((w, i) => (
          <li key={i} className="flex items-baseline gap-1.5">
            {w.line !== undefined && (
              <span className="font-mono text-[10px] px-1 rounded bg-panel border border-line text-ink shrink-0">
                L{w.line}
              </span>
            )}
            <span className="break-words">{w.message}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ImportView({ mode, onClose }: { mode: 'import-sql' | 'import-openapi'; onClose: () => void }) {
  const isSql = mode === 'import-sql'
  const [text, setText] = useState('')
  const [dropActive, setDropActive] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    setText('')
    queueMicrotask(() => textRef.current?.focus())
  }, [mode])

  const preview = useMemo<ImportResult | null>(() => {
    if (!text.trim()) return null
    return isSql ? sqlToElements(text) : openApiToElements(text)
  }, [isSql, text])

  const stats = useMemo(() => {
    if (!preview) return null
    if (isSql) {
      const tables = preview.elements.filter((e) => e.type === 'table')
      const columns = tables.reduce((sum, t) => sum + (t.type === 'table' ? t.columns?.length ?? 0 : 0), 0)
      const rels = preview.elements.filter((e) => e.type === 'arrow' || e.type === 'line').length
      return `${tables.length} table${tables.length === 1 ? '' : 's'} · ${columns} column${columns === 1 ? '' : 's'} · ${rels} relationship${rels === 1 ? '' : 's'}`
    }
    const apis = preview.elements.filter((e) => e.type === 'api')
    const endpoints = apis.reduce((sum, a) => sum + (a.type === 'api' ? a.endpoints?.length ?? 0 : 0), 0)
    return `${apis.length} API group${apis.length === 1 ? '' : 's'} · ${endpoints} endpoint${endpoints === 1 ? '' : 's'}`
  }, [isSql, preview])

  const loadFile = async (file: File | undefined) => {
    if (!file) return
    const content = await file.text()
    setText(content)
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    e.preventDefault()
    setDropActive(false)
    void loadFile(file)
  }

  const handleInsert = () => {
    if (!preview || preview.elements.length === 0) return
    insertAt(preview.elements, canvasApi.center())
    announce(`Imported ${stats ?? `${preview.elements.length} elements`}`)
    onClose()
  }

  return (
    <>
      <div className="flex items-center justify-between px-4 py-3 border-b border-line shrink-0">
        <h2 className="text-[14px] font-semibold text-ink">{TITLES[mode]}</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="h-7 px-2.5 rounded border border-line bg-raised text-[12px] text-ink hover:border-muted/60 flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Load file…</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${TITLES[mode]}`}
            className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className={`flex-1 overflow-y-auto p-4 space-y-3 ${dropActive ? 'bg-accent-soft/20' : ''}`}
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
      >
        <label className="block space-y-1.5">
          <span className="text-[12px] text-muted">
            {isSql
              ? 'Paste or drop PostgreSQL, MySQL, or SQLite DDL (CREATE TABLE / ALTER TABLE).'
              : 'Paste or drop an OpenAPI 3.x JSON document.'}
          </span>
          <textarea
            ref={textRef}
            id="interchange-import-text"
            name="interchange-import-text"
            rows={11}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              isSql
                ? 'CREATE TABLE users (\n  id uuid PRIMARY KEY,\n  email text UNIQUE NOT NULL\n);'
                : '{\n  "openapi": "3.1.0",\n  "info": { "title": "API", "version": "1.0.0" },\n  "paths": {}\n}'
            }
            className="w-full rounded border border-line bg-raised p-2.5 font-mono text-[12px] text-ink placeholder:text-muted outline-none focus:border-accent resize-y"
          />
        </label>

        {preview && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-ink">Preview: {stats}</span>
              {preview.warnings.length > 0 && (
                <span className="text-[11px] text-muted">Warnings do not block import</span>
              )}
            </div>
            <WarningList warnings={preview.warnings} />
          </div>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-line shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="h-7 px-3 rounded border border-line bg-panel text-[12px] text-ink hover:bg-raised"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={!preview || preview.elements.length === 0}
          onClick={handleInsert}
          className="h-7 px-3 rounded bg-accent text-panel text-[12px] font-medium hover:opacity-90 disabled:opacity-45"
        >
          Insert onto canvas
        </button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept={isSql ? '.sql,.ddl,.txt' : '.json,.openapi.json,.txt'}
        className="hidden"
        onChange={(e) => {
          void loadFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </>
  )
}

function ExportView({ mode, onClose }: { mode: 'export-sql' | 'export-openapi'; onClose: () => void }) {
  const isSql = mode === 'export-sql'
  const docName = useStore((s) => s.doc.name)
  const docElements = useStore((s) => s.doc.elements)
  const selection = useStore((s) => s.selection)
  const [copied, setCopied] = useState(false)

  const exported = useMemo(() => {
    const scope = selectExportScope(docElements, selection, isSql ? 'sql' : 'openapi')
    if (isSql) {
      const res = elementsToSqlWithWarnings(scope.elements)
      return {
        scope: scope.scope,
        count: scope.count,
        text: res.sql,
        warnings: res.warnings,
        empty: res.sql.trim().length === 0,
      }
    }
    const res = elementsToOpenApi(scope.elements, docName)
    const hasPaths = Object.keys(res.doc.paths).length > 0
    return {
      scope: scope.scope,
      count: scope.count,
      text: hasPaths ? JSON.stringify(res.doc, null, 2) : '',
      warnings: res.warnings,
      empty: !hasPaths,
    }
  }, [docElements, selection, isSql, docName])

  const handleCopy = async () => {
    if (!exported.text) return
    await navigator.clipboard.writeText(exported.text)
    setCopied(true)
    announce('Copied to clipboard')
    setTimeout(() => setCopied(false), 1800)
  }

  const handleDownload = () => {
    if (!exported.text) return
    const base = slugify(docName)
    if (isSql) downloadText(`${base}.sql`, exported.text, 'application/sql')
    else downloadText(`${base}.openapi.json`, exported.text, 'application/json')
  }

  return (
    <>
      <div className="flex items-center justify-between px-4 py-3 border-b border-line shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-[14px] font-semibold text-ink">{TITLES[mode]}</h2>
          <span className="text-[11px] text-muted px-1.5 py-0.5 rounded bg-raised border border-line shrink-0">
            {exported.scope === 'selection'
              ? `Selection (${exported.count} ${isSql ? 'table' : 'API'}${exported.count === 1 ? '' : 's'})`
              : `Whole canvas (${exported.count} ${isSql ? 'table' : 'API'}${exported.count === 1 ? '' : 's'})`}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Close ${TITLES[mode]}`}
          className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {exported.empty ? (
          <div className="border border-dashed border-line rounded p-6 text-center text-[12px] text-muted space-y-1">
            <p className="font-medium text-ink">
              {isSql ? 'Nothing to export as SQL.' : 'Nothing to export as OpenAPI.'}
            </p>
            <p>
              {isSql
                ? 'No database table elements were found in the selection or canvas. Insert a DB Table first.'
                : 'No REST API endpoints were found in the selection or canvas. WebSocket endpoints are omitted by OpenAPI.'}
            </p>
          </div>
        ) : (
          <textarea
            readOnly
            aria-label={isSql ? 'Exported SQL DDL' : 'Exported OpenAPI JSON'}
            rows={14}
            value={exported.text}
            className="w-full rounded border border-line bg-raised p-2.5 font-mono text-[12px] text-ink outline-none focus:border-accent resize-y"
          />
        )}
        <WarningList warnings={exported.warnings} />
      </div>

      <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-line shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="h-7 px-3 rounded border border-line bg-panel text-[12px] text-ink hover:bg-raised"
        >
          Close
        </button>
        <button
          type="button"
          disabled={exported.empty}
          onClick={() => void handleCopy()}
          className="h-7 px-3 rounded border border-line bg-raised text-[12px] text-ink hover:border-muted/60 flex items-center gap-1.5 disabled:opacity-45"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-accent" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
        <button
          type="button"
          disabled={exported.empty}
          onClick={handleDownload}
          className="h-7 px-3 rounded bg-accent text-panel text-[12px] font-medium flex items-center gap-1.5 hover:opacity-90 disabled:opacity-45"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download</span>
        </button>
      </div>
    </>
  )
}
