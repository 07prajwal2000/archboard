import { create } from 'zustand'
import { addToChat, askToType } from '../ai'
import { canvasActions } from '../canvas'
import type { Action } from '../core/contracts'
import { byId } from '../core/commands'
import { useStore } from '../core/store'
import type { Tool } from '../core/types'
import { ioActions } from '../io'
import { loadPanelLayout, savePanelLayout } from './panelLayout'
import { toggleTheme } from './theme'

export type LibraryTab = 'components' | 'icons' | 'templates' | 'files'
export type PaletteMode = 'all' | 'insert'
export type RightTab = 'inspector' | 'chat'
export type InterchangeMode = 'import-sql' | 'import-openapi' | 'export-sql' | 'export-openapi'

export interface ContextMenuState {
  open: boolean
  x: number
  y: number
}

export interface UiState {
  leftOpen: boolean
  rightOpen: boolean
  rightTab: RightTab
  leftWidth: number
  rightWidth: number
  libraryTab: LibraryTab
  paletteOpen: boolean
  paletteMode: PaletteMode
  shortcutsOpen: boolean
  managerOpen: boolean
  openUrlOpen: boolean
  embedOpen: boolean
  interchangeMode: InterchangeMode | null
  conflictDismissed: boolean
  contextMenu: ContextMenuState
  /** The diagram open in the source editor. A null id is one not added yet. */
  mermaid: { id: string | null; source: string } | null
  statusMessage: string
  notice: { message: string; sticky: boolean } | null
}

const initialLayout = loadPanelLayout()
const RIGHT_TAB = 'archboard-right-tab'
const storedTab = (): RightTab => {
  try {
    return localStorage.getItem(RIGHT_TAB) === 'chat' ? 'chat' : 'inspector'
  } catch {
    return 'inspector'
  }
}

export const useUiStore = create<UiState>()(() => ({
  leftOpen: initialLayout.leftOpen,
  rightOpen: initialLayout.rightOpen,
  rightTab: storedTab(),
  leftWidth: initialLayout.leftWidth,
  rightWidth: initialLayout.rightWidth,
  libraryTab: 'components',
  paletteOpen: false,
  paletteMode: 'all',
  shortcutsOpen: false,
  managerOpen: false,
  openUrlOpen: false,
  embedOpen: false,
  interchangeMode: null,
  conflictDismissed: false,
  contextMenu: { open: false, x: 0, y: 0 },
  mermaid: null,
  statusMessage: '',
  notice: null,
}))

if (typeof window !== 'undefined') {
  let prev = {
    leftOpen: initialLayout.leftOpen,
    rightOpen: initialLayout.rightOpen,
    leftWidth: initialLayout.leftWidth,
    rightWidth: initialLayout.rightWidth,
  }
  useUiStore.subscribe((s) => {
    if (
      s.leftOpen !== prev.leftOpen ||
      s.rightOpen !== prev.rightOpen ||
      s.leftWidth !== prev.leftWidth ||
      s.rightWidth !== prev.rightWidth
    ) {
      prev = {
        leftOpen: s.leftOpen,
        rightOpen: s.rightOpen,
        leftWidth: s.leftWidth,
        rightWidth: s.rightWidth,
      }
      savePanelLayout(prev)
    }
  })
}

/** Shows a tab of the right panel and remembers it. */
export function openRightTab(rightTab: RightTab) {
  try {
    localStorage.setItem(RIGHT_TAB, rightTab)
  } catch {
    // Blocked storage: the choice lasts as long as the page.
  }
  useUiStore.setState({ rightOpen: true, rightTab })
}

/** Opens the panel on a tab, or closes it when that tab is already showing. */
export function toggleRightTab(tab: RightTab) {
  const { rightOpen, rightTab } = useUiStore.getState()
  if (rightOpen && rightTab === tab) {
    useUiStore.setState({ rightOpen: false })
    return
  }
  openRightTab(tab)
  if (tab === 'chat') askToType()
}

export function addSelectionToChat() {
  addToChat(useStore.getState().selection)
  openRightTab('chat')
  askToType()
}

let statusTimer: ReturnType<typeof setTimeout> | null = null

const STICKY_NOTICE_RE =
  /\b(error|failed|fail|conflict|blocked|denied|cannot|could not|unable|quota|exceeded|missing|permission|corrupt|invalid|overwrite)\b/i

export function isStickyNotice(message: string, kind?: string): boolean {
  if (kind === 'error' || kind === 'conflict') return true
  if (kind === 'success' || kind === 'info') return false
  return STICKY_NOTICE_RE.test(message)
}

export function announce(message: string) {
  if (statusTimer) clearTimeout(statusTimer)
  useUiStore.setState({ statusMessage: message })
  statusTimer = setTimeout(() => {
    useUiStore.setState({ statusMessage: '' })
  }, 3000)
}

export function showNotice(message: string, opts: { sticky?: boolean; kind?: string } = {}) {
  if (!message) return
  const sticky = opts.sticky ?? isStickyNotice(message, opts.kind)
  useUiStore.setState({ notice: { message, sticky } })
}

export function dismissNotice() {
  useUiStore.setState({ notice: null })
}

export function openPalette(mode: PaletteMode = 'all') {
  useUiStore.setState((s) => ({
    paletteOpen: s.paletteOpen && s.paletteMode === mode ? false : true,
    paletteMode: mode,
    shortcutsOpen: false,
    managerOpen: false,
  }))
}

export function openContextMenu(x: number, y: number) {
  useUiStore.setState({ contextMenu: { open: true, x, y } })
}

export function closeContextMenu() {
  if (useUiStore.getState().contextMenu.open) {
    useUiStore.setState({ contextMenu: { open: false, x: 0, y: 0 } })
  }
}

export interface ToolMeta {
  tool: Tool
  label: string
  keys: string[]
  /** Less used: in the toolbar's "More tools" menu instead of the row. */
  more?: boolean
}

export const TOOL_META: ToolMeta[] = [
  { tool: 'select', label: 'Select', keys: ['v', '1'] },
  { tool: 'hand', label: 'Hand', keys: ['h'] },
  { tool: 'rect', label: 'Rectangle', keys: ['r', '2'] },
  { tool: 'diamond', label: 'Diamond', keys: ['d', '3'] },
  { tool: 'ellipse', label: 'Ellipse', keys: ['o', '4'] },
  { tool: 'arrow', label: 'Arrow', keys: ['a', '5'] },
  { tool: 'line', label: 'Line', keys: ['l', '6'] },
  { tool: 'draw', label: 'Draw', keys: ['p', '7'] },
  { tool: 'text', label: 'Text', keys: ['t', '8'] },
  { tool: 'note', label: 'Sticky note', keys: ['n'] },
  { tool: 'frame', label: 'Frame', keys: ['f'], more: true },
  { tool: 'eraser', label: 'Eraser', keys: ['e', '0'] },
  { tool: 'laser', label: 'Laser', keys: ['k'], more: true },
]

export function runCanvasAction(id: string): boolean {
  const action = canvasActions.find((a) => a.id === id)
  if (!action) return false
  if (action.enabled && !action.enabled()) return false
  action.run()
  return true
}

export function duplicateSelection() {
  runCanvasAction('edit.duplicate')
}

export function toggleLockSelection() {
  runCanvasAction('arrange.lock')
}

const SAMPLE = `flowchart LR
  client[Client] --> api[API]
  api --> db[(Database)]`
/** A new diagram that never rendered, kept so that closing the editor does not throw it away. */
let unfinished = ''
export const keepUnfinished = (source: string) => { unfinished = source }

/** Opens the Mermaid editor on a diagram, or on a new one. */
export function openMermaid(id: string | null = null) {
  const el = id ? byId(id) : undefined
  if (id && (el?.type !== 'image' || el.locked)) return
  const source = el?.type === 'image' ? el.mermaid ?? '' : unfinished || SAMPLE
  useUiStore.setState({ mermaid: { id, source }, paletteOpen: false, shortcutsOpen: false, managerOpen: false })
}

export const uiActions: Action[] = [
  {
    id: 'ui.insert.mermaid',
    label: 'Insert Mermaid diagram…',
    group: 'Insert',
    run: () => openMermaid(),
  },
  // Insert / Palette / View / File (canvas handles tool.*, edit.*, arrange.*, and view zoom/grid/snap)
  {
    id: 'ui.palette',
    label: 'Command palette',
    group: 'View',
    keys: ['mod+k'],
    run: () => openPalette('all'),
  },
  {
    id: 'ui.insert',
    label: 'Insert component or template',
    group: 'Insert',
    keys: ['/'],
    run: () => openPalette('insert'),
  },
  {
    id: 'ui.shortcuts',
    label: 'Keyboard shortcuts',
    group: 'View',
    keys: ['?'],
    run: () => useUiStore.setState((s) => ({ shortcutsOpen: !s.shortcutsOpen, paletteOpen: false, managerOpen: false })),
  },
  {
    id: 'ui.contextMenu',
    label: 'Open context menu',
    group: 'View',
    keys: ['shift+f10'],
    run: () => {
      const x = Math.round(window.innerWidth / 2)
      const y = Math.round(window.innerHeight / 2)
      openContextMenu(x, y)
    },
  },
  {
    id: 'ui.view.library',
    label: 'Toggle library panel',
    group: 'View',
    keys: ['mod+b'],
    run: () => useUiStore.setState((s) => ({ leftOpen: !s.leftOpen })),
  },
  {
    id: 'ui.view.inspector',
    label: 'Toggle inspector panel',
    group: 'View',
    keys: ['mod+shift+b'],
    run: () => toggleRightTab('inspector'),
  },
  {
    id: 'ui.view.chat',
    label: 'Toggle AI chat',
    group: 'View',
    keys: ['mod+i'],
    run: () => toggleRightTab('chat'),
  },
  {
    id: 'ui.ai.add',
    label: 'Add to AI chat',
    group: 'Edit',
    enabled: () => useStore.getState().selection.length > 0,
    run: addSelectionToChat,
  },
  {
    id: 'ui.view.theme',
    label: 'Toggle light / dark theme',
    group: 'View',
    run: toggleTheme,
  },

  // File / Canvas manager / Interchange
  {
    id: 'ui.file.manager',
    label: 'Manage canvases…',
    group: 'File',
    keys: ['mod+shift+o'],
    run: () => useUiStore.setState((s) => ({ managerOpen: !s.managerOpen, paletteOpen: false, shortcutsOpen: false })),
  },
  {
    id: 'ui.file.embed',
    label: 'Embed in a page…',
    group: 'File',
    run: () => useUiStore.setState({ embedOpen: true, paletteOpen: false, shortcutsOpen: false, managerOpen: false }),
  },
  {
    id: 'ui.file.importSql',
    label: 'Import SQL DDL…',
    group: 'File',
    run: () => useUiStore.setState({ interchangeMode: 'import-sql', paletteOpen: false, shortcutsOpen: false, managerOpen: false }),
  },
  {
    id: 'ui.file.importOpenApi',
    label: 'Import OpenAPI JSON…',
    group: 'File',
    run: () => useUiStore.setState({ interchangeMode: 'import-openapi', paletteOpen: false, shortcutsOpen: false, managerOpen: false }),
  },
  {
    id: 'ui.file.exportSql',
    label: 'Export SQL DDL…',
    group: 'File',
    run: () => useUiStore.setState({ interchangeMode: 'export-sql', paletteOpen: false, shortcutsOpen: false, managerOpen: false }),
  },
  {
    id: 'ui.file.exportOpenApi',
    label: 'Export OpenAPI JSON…',
    group: 'File',
    run: () => useUiStore.setState({ interchangeMode: 'export-openapi', paletteOpen: false, shortcutsOpen: false, managerOpen: false }),
  },
]

/** Merged list over canvas, io, and ui actions, keeping module order so canvas/io win on duplicate keys. */
export function getAllActions(): Action[] {
  const seenIds = new Set<string>()
  const merged: Action[] = []
  for (const list of [canvasActions, ioActions, uiActions]) {
    for (const action of list) {
      if (seenIds.has(action.id)) continue
      seenIds.add(action.id)
      merged.push(action)
    }
  }
  return merged
}
