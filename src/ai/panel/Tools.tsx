/** The MCP servers and tools of the open chat, each switched on or off. */
import { Wrench } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { connect } from '../mcp'
import { setOff, useAi, type Session } from '../session'
import { iconButton } from './ui'

type Listing = { tools?: { name: string; description?: string }[]; error?: string }

export function ToolsMenu({ session }: { session: Session }) {
  const servers = useAi((s) => s.servers)
  const off = session.state((s) => s.off)
  const [open, setOpen] = useState(false)
  const [lists, setLists] = useState<Record<string, Listing>>({})
  const button = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDivElement>(null)

  // Only an open list contacts servers, and only those switched on.
  useEffect(() => {
    if (!open) return
    let alive = true
    for (const server of servers) {
      if (off.includes(server.id)) continue
      const put = (listing: Listing) => {
        if (alive) setLists((old) => ({ ...old, [server.id]: listing }))
      }
      connect(server).then((c) => put({ tools: c.tools }), (error: Error) => put({ error: error.message }))
    }
    return () => {
      alive = false
    }
  }, [open, servers, off])

  useEffect(() => {
    if (open) dialog.current?.querySelector('input')?.focus()
  }, [open])

  if (!servers.length) return null

  const toggle = (key: string, label: string, mono?: boolean, title?: string) => (
    <label className="flex items-center gap-2 py-0.5 cursor-pointer" title={title}>
      <span className={`flex-1 min-w-0 break-words ${mono ? 'font-mono text-[11px]' : 'font-medium'}`}>{label}</span>
      <input type="checkbox" role="switch" className="ai-switch" checked={!off.includes(key)} onChange={(e) => setOff(session, key, !e.target.checked)} />
    </label>
  )

  return (
    <div
      className="flex"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        e.preventDefault()
        setOpen(false)
        button.current?.focus()
      }}
      // Tabbing or clicking to something else closes it.
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={button}
        type="button"
        className={`${iconButton} ${open ? 'bg-raised' : ''}`}
        aria-label="Tools"
        title="Tools from MCP servers"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Wrench className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div
          ref={dialog}
          role="dialog"
          aria-label="Tools"
          className="ai-tools overflow-y-auto rounded border border-line bg-panel p-2 text-[12px] space-y-2"
        >
          {servers.map((server) => {
            const { tools, error } = lists[server.id] ?? {}
            const on = !off.includes(server.id)
            return (
              <div key={server.id} role="group" aria-label={server.name}>
                {toggle(server.id, server.name)}
                {on && (
                  <div className="border-l border-line pl-2">
                    {error ? <p role="alert" className="text-[11px] text-danger break-words">{error}</p>
                      : !tools ? <p role="status" className="text-[11px] text-muted">Connecting…</p>
                      : !tools.length ? <p className="text-[11px] text-muted">No tools.</p>
                      : tools.map((t) => <div key={t.name}>{toggle(`${server.id}/${t.name}`, t.name, true, t.description)}</div>)}
                  </div>
                )}
              </div>
            )
          })}
          <p className="text-[10px] text-muted">For this chat, from the next request.</p>
        </div>
      )}
    </div>
  )
}
