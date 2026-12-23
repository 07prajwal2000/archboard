/** The chat tab. Loaded on demand with everything it needs; see ../index. */
import { useEffect, useState } from 'react'
import * as z from 'zod'
import { useStore } from '../../core/store'
import { loadSettings, openSession, useAi, type Session } from '../session'
import { ChatView } from './ChatView'
import { Settings } from './Settings'
import './panel.css'

// The page forbids eval, which zod would otherwise try.
z.config({ jitless: true })

/** Shortcuts that still belong to the app while the chat has focus. Every other key stays here. */
const APP_KEYS = new Set(['i', 'k', 's', 'o', 'b'])

export function Panel() {
  const docId = useStore((s) => s.doc.id)
  const connectors = useAi((s) => s.connectors)
  const [session, setSession] = useState<Session | null>(null)
  const [settings, setSettings] = useState(false)

  useEffect(() => void loadSettings(), [])
  useEffect(() => {
    let alive = true
    void openSession(docId).then((s) => {
      if (alive) setSession(s)
    })
    return () => {
      alive = false
    }
  }, [docId])

  return (
    <div
      className="flex-1 min-h-0 flex flex-col"
      onKeyDown={(e) => {
        if (!((e.ctrlKey || e.metaKey) && APP_KEYS.has(e.key.toLowerCase()))) e.stopPropagation()
      }}
    >
      {!connectors || session?.docId !== docId ? null
        : settings || !connectors.length ? <Settings onClose={() => setSettings(false)} />
        : <ChatView key={docId} session={session} onSettings={() => setSettings(true)} />}
    </div>
  )
}
