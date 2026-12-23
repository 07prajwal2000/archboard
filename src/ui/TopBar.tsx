import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Database,
  FolderOpen,
  Keyboard,
  Loader2,
  MessageSquare,
  Moon,
  PanelLeft,
  PanelRight,
  Redo2,
  RefreshCw,
  Search,
  Share2,
  Sun,
  Undo2,
} from 'lucide-react'
import { change, redo, undo, useStore } from '../core/store'
import {
  ioActions,
  reconnectFile,
  renameDoc,
  useFileLink,
  useSaveError,
  goHome,
  useSaveState,
  type FileLinkState,
  type SaveState,
} from '../io'
import { announce, openPalette, toggleRightTab, useUiStore } from './actions'
import { formatKey } from './keys'
import { ImageFormatSubmenu } from './MenuSubmenu'
import { showAnchoredPopover } from './popover'
import { toggleTheme, useTheme } from './theme'

const HIDDEN_SUBMENU_ACTION_IDS = new Set([
  'file.copyPng',
  'file.copyJpg',
  'file.copySvg',
  'file.exportPng',
  'file.exportJpg',
  'file.exportSvg',
])

export function TopBar() {
  const docId = useStore((s) => s.doc.id)
  const docName = useStore((s) => s.doc.name)
  const canUndo = useStore((s) => s.past.length > 0)
  const canRedo = useStore((s) => s.future.length > 0)
  const leftOpen = useUiStore((s) => s.leftOpen)
  const rightOpen = useUiStore((s) => s.rightOpen)
  const rightTab = useUiStore((s) => s.rightTab)
  const saveState = useSaveState()
  const saveError = useSaveError()
  const fileLink = useFileLink()
  const theme = useTheme()

  const [editingName, setEditingName] = useState(false)
  const [draftName, setDraftName] = useState(docName)
  const [menuOpenCount, setMenuOpenCount] = useState(0)
  const nameInputRef = useRef<HTMLInputElement>(null)
  const exportBtnRef = useRef<HTMLButtonElement>(null)
  const exportPopRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!editingName) setDraftName(docName)
  }, [docName, editingName])

  useEffect(() => {
    if (editingName) {
      nameInputRef.current?.focus()
      nameInputRef.current?.select()
    }
  }, [editingName])

  const commitName = () => {
    setEditingName(false)
    const next = draftName.trim()
    if (!next || next === docName) {
      setDraftName(docName)
      return
    }
    change(() => ({ name: next }))
    void renameDoc(docId, next)
    announce(`Renamed canvas to ${next}`)
  }

  const shareActions = ioActions.filter(
    (a) => (a.group === 'File' || !a.group) && !HIDDEN_SUBMENU_ACTION_IDS.has(a.id),
  )

  return (
    <header className="h-10 shrink-0 bg-panel border-b border-line px-2 flex items-center justify-between gap-2 z-20 select-none">
      {/* Left section: brand, panel toggle, canvas switcher, inline rename, save state */}
      <div className="flex items-center gap-1 min-w-0">
        <a
          href="./"
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey) return
            e.preventDefault()
            void goHome()
          }}
          aria-label="Home"
          title="Home"
          className="h-7 w-7 shrink-0 flex items-center justify-center rounded hover:bg-raised"
        >
          <img src="./icon.svg" alt="" className="w-4 h-4" />
        </a>

        <button
          type="button"
          onClick={() => useUiStore.setState((s) => ({ leftOpen: !s.leftOpen }))}
          aria-label="Toggle library panel"
          aria-pressed={leftOpen}
          title={`Library (${formatKey('mod+b')})`}
          className={`h-7 w-7 flex items-center justify-center rounded border transition-colors ${
            leftOpen ? 'bg-accent-soft text-accent border-line' : 'border-transparent text-muted hover:text-ink hover:bg-raised'
          }`}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="h-4 w-px bg-line mx-0.5 hidden sm:block" aria-hidden="true" />

        <button
          type="button"
          onClick={() => useUiStore.setState({ managerOpen: true, paletteOpen: false, shortcutsOpen: false })}
          title={`Switch canvas (${formatKey('mod+shift+o')})`}
          aria-label="Switch or manage canvases"
          className="h-7 px-1.5 flex items-center gap-1 rounded text-muted hover:text-ink hover:bg-raised shrink-0"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <ChevronDown className="w-3 h-3" />
        </button>

        {editingName ? (
          <input
            ref={nameInputRef}
            type="text"
            value={draftName}
            aria-label="Canvas name"
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitName()
              if (e.key === 'Escape') {
                setDraftName(docName)
                setEditingName(false)
              }
            }}
            className="h-7 px-2 bg-raised border border-accent rounded text-ink text-[13px] font-medium w-36 sm:w-52 outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftName(docName)
              setEditingName(true)
            }}
            title="Rename canvas"
            className="h-7 px-2 rounded text-[13px] font-medium text-ink hover:bg-raised truncate max-w-[140px] sm:max-w-[240px]"
          >
            {docName}
          </button>
        )}

        {fileLink.status === 'needs-permission' ? (
          <button
            type="button"
            onClick={() => void reconnectFile()}
            title={`Permission needed for ${fileLink.name ?? 'file'}. Click to reconnect.`}
            className="h-6 px-1.5 rounded border border-accent/50 bg-accent-soft text-accent text-[11px] font-medium flex items-center gap-1 shrink-0 hover:opacity-90"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            <span>Reconnect</span>
            {fileLink.name && <span className="hidden lg:inline font-mono max-w-[110px] truncate">{fileLink.name}</span>}
          </button>
        ) : fileLink.status === 'conflict' ? (
          <button
            type="button"
            onClick={() => useUiStore.setState({ conflictDismissed: false })}
            role="alert"
            title={`${fileLink.name ?? 'File'} changed on disk. Click to resolve.`}
            className="h-6 px-1.5 rounded border border-danger/50 bg-panel text-danger text-[11px] font-medium flex items-center gap-1 shrink-0 hover:bg-raised"
          >
            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
            <span>Conflict</span>
          </button>
        ) : fileLink.status === 'error' ? (
          <div
            role="alert"
            aria-live="assertive"
            title={fileLink.error ?? 'Local file error'}
            className="h-6 px-1.5 rounded border border-danger/40 text-danger text-[11px] font-medium flex items-center gap-1 shrink-0"
          >
            <AlertCircle className="w-3 h-3" aria-hidden="true" />
            <span>File error</span>
            {fileLink.error && <span className="sr-only">: {fileLink.error}</span>}
          </div>
        ) : (
          <SaveStatus state={saveState} error={saveError} link={fileLink} />
        )}
      </div>

      {/* Center: compact command palette trigger */}
      <button
        type="button"
        onClick={() => openPalette('all')}
        className="hidden md:flex items-center gap-2 h-7 px-2.5 rounded border border-line bg-raised text-muted hover:text-ink hover:border-muted/50 text-[12px] min-w-[200px] justify-between whitespace-nowrap shrink-0"
        aria-label="Open command palette"
      >
        <span className="flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5" />
          <span>Search commands…</span>
        </span>
        <kbd className="font-mono text-[10px] px-1 py-px rounded border border-line bg-panel text-muted">
          {formatKey('mod+k')}
        </kbd>
      </button>

      {/* Right section: undo/redo, shortcuts, theme, share/export, inspector toggle */}
      <div className="flex items-center gap-1 shrink-0">
        <div className="flex items-center">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            aria-label="Undo"
            title={`Undo (${formatKey('mod+z')})`}
            className="h-7 w-7 flex items-center justify-center rounded text-ink hover:bg-raised disabled:opacity-35 disabled:hover:bg-transparent"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            aria-label="Redo"
            title={`Redo (${formatKey('mod+shift+z')})`}
            className="h-7 w-7 flex items-center justify-center rounded text-ink hover:bg-raised disabled:opacity-35 disabled:hover:bg-transparent"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => openPalette('all')}
          aria-label="Command palette"
          title={`Command palette (${formatKey('mod+k')})`}
          className="md:hidden h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
        >
          <Search className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => useUiStore.setState({ shortcutsOpen: true, paletteOpen: false, managerOpen: false })}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          className="hidden sm:flex h-7 w-7 items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
        >
          <Keyboard className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          ref={exportBtnRef}
          type="button"
          onClick={() => {
            setMenuOpenCount((n) => n + 1)
            showAnchoredPopover(exportPopRef.current, exportBtnRef.current, { align: 'right' })
          }}
          aria-haspopup="menu"
          aria-label="Share and export"
          className="h-7 px-2 flex items-center gap-1.5 rounded border border-line bg-panel hover:bg-raised text-ink text-[12px] font-medium"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Share</span>
        </button>

        <div
          ref={exportPopRef}
          popover="auto"
          role="menu"
          aria-label="Share and export menu"
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget && (e.target as HTMLElement).closest('[role="menu"]') !== e.currentTarget) {
              return
            }
            const items = Array.from(
              e.currentTarget.querySelectorAll<HTMLButtonElement>(
                ':scope > button[role="menuitem"]:not(:disabled), :scope > div > button[role="menuitem"]:not(:disabled)',
              ),
            )
            if (!items.length) return
            const idx = items.indexOf(document.activeElement as HTMLButtonElement)
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              items[(idx + 1) % items.length].focus()
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              items[(idx - 1 + items.length) % items.length].focus()
            } else if (e.key === 'Home') {
              e.preventDefault()
              items[0].focus()
            } else if (e.key === 'End') {
              e.preventDefault()
              items[items.length - 1].focus()
            }
          }}
          className="w-64 bg-panel border border-line rounded-md p-1 text-ink text-[12px] overflow-visible"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              exportPopRef.current?.hidePopover()
              useUiStore.setState({ managerOpen: true })
            }}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-raised text-left whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5 text-muted shrink-0" />
            <span className="flex-1">Manage canvases…</span>
            <span className="font-mono text-[10px] text-muted shrink-0">{formatKey('mod+shift+o')}</span>
          </button>
          <div className="my-1 border-t border-line" role="separator" />
          <ImageFormatSubmenu
            mode="copy"
            label="Copy as"
            onDone={() => exportPopRef.current?.hidePopover()}
          />
          <ImageFormatSubmenu
            mode="export"
            label="Export as"
            onDone={() => exportPopRef.current?.hidePopover()}
          />
          <div className="my-1 border-t border-line" role="separator" />
          {(
            [
              ['import-sql', 'Import SQL DDL…'],
              ['import-openapi', 'Import OpenAPI JSON…'],
              ['export-sql', 'Export SQL DDL…'],
              ['export-openapi', 'Export OpenAPI JSON…'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="menuitem"
              onClick={() => {
                exportPopRef.current?.hidePopover()
                useUiStore.setState({ interchangeMode: mode })
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-raised text-left"
            >
              <span className="flex-1 truncate">{label}</span>
            </button>
          ))}
          {shareActions.length > 0 && <div className="my-1 border-t border-line" role="separator" />}
          {shareActions
            .filter((action) => !action.enabled || action.enabled())
            .map((action) => (
              <button
                key={`${action.id}:${menuOpenCount}`}
                type="button"
                role="menuitem"
                onClick={() => {
                  exportPopRef.current?.hidePopover()
                  action.run()
                }}
                className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-raised text-left whitespace-nowrap"
              >
                <span className="flex-1 truncate">{action.label}</span>
                {action.keys?.[0] && (
                  <span className="font-mono text-[10px] text-muted shrink-0">{formatKey(action.keys[0])}</span>
                )}
              </button>
            ))}
          {shareActions.length === 0 && (
            <div className="px-2 py-1.5 text-[11px] text-muted border-t border-line mt-1 pt-1.5">
              Export and share actions appear here once loaded.
            </div>
          )}
        </div>

        <div className="h-4 w-px bg-line mx-0.5 hidden sm:block" aria-hidden="true" />

        {(
          [
            ['chat', 'Toggle AI chat', `AI chat (${formatKey('mod+i')})`, MessageSquare],
            ['inspector', 'Toggle inspector panel', `Inspector (${formatKey('mod+shift+b')})`, PanelRight],
          ] as const
        ).map(([tab, label, title, Glyph]) => (
          <button
            key={tab}
            type="button"
            onClick={() => toggleRightTab(tab)}
            aria-label={label}
            aria-pressed={rightOpen && rightTab === tab}
            title={title}
            // On phones the chat button is enough: the panel it opens has both tabs.
            className={`h-7 w-7 shrink-0 flex items-center justify-center rounded border transition-colors ${tab === 'inspector' ? 'max-sm:hidden' : ''} ${
              rightOpen && rightTab === tab ? 'bg-accent-soft text-accent border-line' : 'border-transparent text-muted hover:text-ink hover:bg-raised'
            }`}
          >
            <Glyph className="w-4 h-4" />
          </button>
        ))}
      </div>
    </header>
  )
}

/** "Edited", "Saving", then where it is saved. A fixed width, so nothing beside it moves; only errors are announced. */
function SaveStatus({ state, error, link }: { state: SaveState; error: string | null; link: FileLinkState }) {
  const linked = link.status === 'linked' || link.status === 'saving'
  const shown =
    state === 'error' ? 'error'
    : state === 'saving' || link.status === 'saving' ? 'saving'
    : state === 'edited' || (linked && link.unsaved) ? 'edited'
    : 'saved'
  const where = linked ? (link.name ?? 'Linked') : 'Saved in browser'
  const [Glyph, label, title] = {
    error: [AlertCircle, 'Save error', error || 'Failed to save changes'],
    saving: [Loader2, 'Saving', linked ? `Saving ${where}…` : 'Saving in browser…'],
    edited: [Clock, 'Edited', linked ? `Edits not yet written to ${where}` : 'Edits not saved yet'],
    saved: [linked ? Check : Database, where, linked ? `Saved to local file: ${where}` : link.supported ? 'Not linked to a file — saved in browser storage' : 'Not linked — browser saves via download (autosaved in browser)'],
  }[shown] as [typeof Check, string, string]
  return (
    <div
      role={shown === 'error' ? 'alert' : undefined}
      title={title}
      data-save-state={shown}
      className={`flex items-center gap-1 text-[11px] px-1.5 h-6 shrink-0 w-6 md:w-[128px] ${shown === 'error' ? 'text-danger' : 'text-muted'}`}
    >
      <Glyph className={`w-3 h-3 shrink-0 ${shown === 'saving' ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span className="sr-only md:not-sr-only md:truncate">{label}</span>
      {shown === 'error' && error && <span className="sr-only">: {error}</span>}
    </div>
  )
}
