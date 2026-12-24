import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Canvas } from '../canvas'
import { Notice } from '../Notice'
import { dismissNotice, getAllActions, openContextMenu, openMermaid, showNotice, useUiStore } from './actions'
import { CanvasManager } from './CanvasManager'
import { CommandPalette } from './CommandPalette'
import { ConflictDialog } from './ConflictDialog'
import { ContextMenu } from './ContextMenu'
import { EmbedDialog } from './EmbedDialog'
import { EmptyState } from './EmptyState'
import { InterchangeDialog } from './InterchangeDialog'
import { useKeyHandler } from './keys'
import { LibraryPanel } from './LibraryPanel'
import { MermaidDialog } from './MermaidDialog'
import { OpenUrlDialog } from './OpenUrlDialog'
import { clampPanelWidth } from './panelLayout'
import { RightPanel } from './RightPanel'
import { ShortcutsDialog } from './ShortcutsDialog'
import { useThemeSync } from './theme'
import { ToolBar } from './ToolBar'
import { TopBar } from './TopBar'
import { ZoomControl } from './ZoomControl'

const NARROW_QUERY = '(max-width: 899px)'

export function App() {
  useThemeSync()
  useKeyHandler(getAllActions)

  const statusMessage = useUiStore((s) => s.statusMessage)
  const notice = useUiStore((s) => s.notice)
  const [noticePaused, setNoticePaused] = useState(false)
  const wasNarrowRef = useRef<boolean>(typeof window !== 'undefined' && window.innerWidth < 900)

  useEffect(() => {
    if (!notice || notice.sticky || noticePaused) return
    const timer = setTimeout(dismissNotice, 4000)
    return () => clearTimeout(timer)
  }, [notice, noticePaused])

  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia(NARROW_QUERY)
    const onChange = () => {
      if (mq.matches && !wasNarrowRef.current) {
        useUiStore.setState({ leftOpen: false, rightOpen: false })
      }
      wasNarrowRef.current = mq.matches
    }
    const onResize = () => {
      if (window.innerWidth < 900) return
      const s = useUiStore.getState()
      const leftWidth = clampPanelWidth('left', s.leftWidth, window.innerWidth, s.rightOpen ? s.rightWidth : 0)
      const rightWidth = clampPanelWidth('right', s.rightWidth, window.innerWidth, s.leftOpen ? leftWidth : 0)
      if (leftWidth !== s.leftWidth || rightWidth !== s.rightWidth) {
        useUiStore.setState({ leftWidth, rightWidth })
      }
    }
    mq.addEventListener('change', onChange)
    window.addEventListener('resize', onResize)
    return () => {
      mq.removeEventListener('change', onChange)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  useEffect(() => {
    const onOpenUrl = () => {
      useUiStore.setState({
        openUrlOpen: true,
        paletteOpen: false,
        shortcutsOpen: false,
        managerOpen: false,
      })
    }
    const onNotice = (e: Event) => {
      const detail = (e as CustomEvent<unknown>).detail
      if (detail && typeof detail === 'object' && 'message' in detail && typeof detail.message === 'string') {
        const kind = 'kind' in detail && typeof detail.kind === 'string' ? detail.kind : undefined
        const sticky = 'sticky' in detail && typeof detail.sticky === 'boolean' ? detail.sticky : undefined
        setNoticePaused(false)
        showNotice(detail.message, { kind, sticky })
      } else if (typeof detail === 'string') {
        setNoticePaused(false)
        showNotice(detail)
      }
    }
    const onMermaid = (e: Event) => openMermaid((e as CustomEvent<string>).detail)
    window.addEventListener('archboard:mermaid', onMermaid)
    window.addEventListener('archboard:open-url', onOpenUrl)
    window.addEventListener('archboard:notice', onNotice)
    return () => {
      window.removeEventListener('archboard:mermaid', onMermaid)
      window.removeEventListener('archboard:open-url', onOpenUrl)
      window.removeEventListener('archboard:notice', onNotice)
    }
  }, [])

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-canvas text-ink">
      <TopBar />

      <div className="flex-1 min-h-0 relative flex overflow-hidden">
        <LibraryPanel />

        <main
          aria-label="Canvas workspace"
          className="flex-1 min-w-0 h-full relative overflow-hidden bg-canvas"
          onContextMenu={(e) => {
            e.preventDefault()
            openContextMenu(e.clientX, e.clientY)
          }}
        >
          <div className="absolute inset-0">
            <Canvas />
          </div>

          <EmptyState />

          <div className="pointer-events-none absolute top-2.5 inset-x-0 flex justify-center px-2 z-10">
            <ToolBar />
          </div>

          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10">
            <ZoomControl />
          </div>

          {notice && (
            <Notice
              danger={notice.sticky}
              role={notice.sticky ? 'alert' : 'status'}
              aria-live={notice.sticky ? 'assertive' : 'polite'}
              onMouseEnter={() => setNoticePaused(true)}
              onMouseLeave={() => setNoticePaused(false)}
              onFocus={() => setNoticePaused(true)}
              onBlur={() => setNoticePaused(false)}
              className="absolute bottom-2.5 right-2.5 z-20 max-w-[min(360px,calc(100%-160px))]"
            >
              <span className="flex-1 min-w-0">{notice.message}</span>
              <button
                type="button"
                onClick={dismissNotice}
                aria-label="Dismiss notice"
                className="h-5 w-5 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </Notice>
          )}
        </main>

        <RightPanel />
      </div>

      <CommandPalette />
      <ShortcutsDialog />
      <CanvasManager />
      <OpenUrlDialog />
      <EmbedDialog />
      <InterchangeDialog />
      <ConflictDialog />
      <MermaidDialog />
      <ContextMenu />

      <div role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </div>
    </div>
  )
}
