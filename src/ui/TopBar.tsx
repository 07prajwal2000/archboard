import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Database,
  Keyboard,
  Loader2,
  Menu,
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
  reconnectFile,
  renameDoc,
  useFileLink,
  useSaveError,
  goHome,
  useSaveState,
  type FileLinkState,
  type SaveState,
} from '../io'
import { announce, getAllActions, openPalette, toggleRightTab, useUiStore } from './actions'
import { formatKey } from './keys'
import { ImageFormatSubmenu } from './MenuSubmenu'
import { showAnchoredPopover } from './popover'
import { toggleTheme, useTheme } from './theme'

/** What works on files and canvases, by action id. */
const MAIN_MENU = [
  ['file.new', 'file.newInFolder', 'file.open', 'file.openFolder', 'file.openUrl'],
  ['file.save', 'file.saveAs', 'file.toggleDiskAutosave', 'file.reconnect'],
  ['ui.file.importSql', 'ui.file.importOpenApi'],
  ['ui.file.manager', 'file.home'],
]
/** Only what takes the diagram somewhere else. Copy as and Export as go above. */
const SHARE_MENU = [['ui.file.embed'], ['ui.file.exportSql', 'ui.file.exportOpenApi']]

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
  const nameInputRef = useRef<HTMLInputElement>(null)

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

        <TopMenu
          label="Menu"
          align="left"
          groups={MAIN_MENU}
          buttonClass="h-7 w-7 shrink-0 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
        >
          <Menu className="w-4 h-4" />
        </TopMenu>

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

        <TopMenu
          label="Share and export"
          align="right"
          groups={SHARE_MENU}
          buttonClass="h-7 px-2 flex items-center gap-1.5 rounded border border-line bg-panel hover:bg-raised text-ink text-[12px] font-medium"
          top={(close) => (
            <>
              <ImageFormatSubmenu mode="copy" label="Copy as" onDone={close} />
              <ImageFormatSubmenu mode="export" label="Export as" onDone={close} />
            </>
          )}
        >
          <Share2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Share</span>
        </TopMenu>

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

/** A top bar button and the menu it opens: groups of actions, with a line between them. */
function TopMenu({ label, align, buttonClass, groups, top, children }: {
  label: string
  align: 'left' | 'right'
  buttonClass: string
  groups: string[][]
  /** Items that are not actions, above the first group. */
  top?: (close: () => void) => ReactNode
  children: ReactNode
}) {
  const button = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const id = useId()
  // Only to render again at every opening, so that labels and `enabled()` are read afresh.
  const [, setOpened] = useState(0)
  const close = () => pop.current?.hidePopover()
  const actions = new Map(getAllActions().map((a) => [a.id, a]))
  const shown = groups
    .map((ids) => ids.flatMap((id) => actions.get(id) ?? []).filter((a) => !a.enabled || a.enabled()))
    .filter((group) => group.length)

  return (
    <>
      <button
        ref={button}
        type="button"
        // Named as the opener so that pressing it again is not an outside click, which would close and then reopen.
        popoverTarget={id}
        onClick={(e) => {
          e.preventDefault()
          setOpened((n) => n + 1)
          showAnchoredPopover(pop.current, button.current, { align })
          pop.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
        }}
        aria-haspopup="menu"
        aria-label={label}
        title={label}
        className={buttonClass}
      >
        {children}
      </button>

      <div
        ref={pop}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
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
        // Scrolls in a short window. The submenus are fixed, so this does not clip them.
        className="w-60 max-h-[calc(100dvh-56px)] overflow-y-auto bg-panel border border-line rounded-md p-1 text-ink text-[12px]"
      >
        {top?.(close)}
        {shown.map((group, i) => (
          // By position: a new key at opening would replace the button that was just focused.
          <div key={i}>
            {i > 0 && <div className="my-1 border-t border-line" role="separator" />}
            {group.map((action) => (
              <button
                key={action.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  close()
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
          </div>
        ))}
      </div>
    </>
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
