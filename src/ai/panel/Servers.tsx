/** The MCP servers, and the form for one. */
import { ArrowLeft, Eye, EyeOff, Pencil, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { newId } from '../../core/store'
import { MCP_PRESETS, serverProblem, testServer, type Auth, type McpServer } from '../mcp'
import { setServers, useAi } from '../session'
import { button, field, iconButton, primary } from './ui'

const fromPreset = (id: string, name: string): McpServer => ({
  id, name, url: MCP_PRESETS.find((p) => p.name === name)?.url ?? '', auth: { type: 'none' },
})
const BLANK_AUTH: Record<Auth['type'], Auth> = {
  none: { type: 'none' },
  bearer: { type: 'bearer', token: '' },
  basic: { type: 'basic', user: '', password: '' },
  headers: { type: 'headers', headers: [{ name: '', value: '' }] },
}

export function Servers({ onEditing }: { onEditing: (editing: boolean) => void }) {
  const servers = useAi((s) => s.servers)
  const [draft, setDraft] = useState<McpServer | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const edit = (server: McpServer | null) => {
    setDraft(server)
    onEditing(!!server)
  }

  return (
    <section aria-label="MCP servers" className={`space-y-2 ${draft ? '' : 'border-t border-line pt-3'}`}>
      <div className="flex items-center gap-1">
        {draft && (
          <button type="button" className={iconButton} aria-label="Back to settings" onClick={() => edit(null)}>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        )}
        <h2 className="text-[11px] font-semibold uppercase tracking-wide">{draft ? 'MCP server' : 'MCP servers'}</h2>
      </div>
      {draft ? (
        <Form
          key={draft.id}
          initial={draft}
          added={!servers.some((s) => s.id === draft.id)}
          onDone={(saved) => {
            void setServers(servers.some((s) => s.id === saved.id) ? servers.map((s) => (s.id === saved.id ? saved : s)) : [...servers, saved])
            edit(null)
          }}
        />
      ) : (
        <>
          <p className="text-[11px] text-muted">Tools for the model, such as web search and docs, to look up what it does not know.</p>
          <ul className="space-y-1">
            {servers.map((s) => (
              <li key={s.id} className="flex items-center gap-1 rounded border border-line px-2 py-1">
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium">{s.name}</div>
                  <div className="truncate text-[11px] text-muted">{s.url.split('?')[0]}</div>
                </div>
                {deleting === s.id ? (
                  <button
                    type="button"
                    autoFocus
                    onBlur={() => setDeleting(null)}
                    className={`${button} !text-danger`}
                    onClick={() => void setServers(servers.filter((x) => x.id !== s.id))}
                  >
                    {s.auth.type === 'none' ? 'Delete server' : 'Delete with credentials'}
                  </button>
                ) : (
                  <>
                    <button type="button" className={iconButton} aria-label={`Edit ${s.name}`} onClick={() => edit(s)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" className={iconButton} aria-label={`Delete ${s.name}`} onClick={() => setDeleting(s.id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className={button} onClick={() => edit(fromPreset(newId(), MCP_PRESETS[0].name))}>Add MCP server</button>
        </>
      )}
    </section>
  )
}

function Form({ initial, added, onDone }: { initial: McpServer; added: boolean; onDone: (s: McpServer) => void }) {
  const [s, setS] = useState(initial)
  const [show, setShow] = useState(false)
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null)
  const [working, setWorking] = useState(false)
  const patch = (p: Partial<McpServer>) => { setS((old) => ({ ...old, ...p })); setStatus(null) }
  const { auth } = s
  const preset = MCP_PRESETS.find((p) => p.url === s.url.trim())?.name ?? ''

  /** What would be saved. */
  const complete = (): McpServer => {
    const url = s.url.trim()
    return {
      ...s,
      url,
      name: s.name.trim() || preset || (URL.canParse(url) ? new URL(url).hostname : ''),
      auth: auth.type === 'bearer' ? { ...auth, token: auth.token.trim() }
        : auth.type === 'headers' ? { ...auth, headers: auth.headers.map((h) => ({ name: h.name.trim(), value: h.value.trim() })).filter((h) => h.name) }
        : auth,
    }
  }
  const problem = serverProblem(complete())

  const test = async () => {
    setWorking(true)
    setStatus({ text: 'Connecting…' })
    try {
      const tools = await testServer(complete())
      setStatus({ text: tools.length ? `Connected. ${tools.length === 1 ? '1 tool' : `${tools.length} tools`}: ${tools.join(', ')}` : 'Connected, but it offers no tools.' })
    } catch (error) {
      setStatus({ text: (error as Error).message, bad: true })
    }
    setWorking(false)
  }

  const label = 'block space-y-1 text-[11px] text-muted'
  const secret = { type: show ? 'text' : 'password', autoComplete: 'new-password', spellCheck: false, className: `${field} font-mono` }
  const reveal = (
    <button type="button" className={iconButton} aria-label={show ? 'Hide secrets' : 'Show secrets'} aria-pressed={show} onClick={() => setShow(!show)}>
      {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
    </button>
  )
  const setHeader = (i: number, p: { name?: string; value?: string }) => {
    if (auth.type === 'headers') patch({ auth: { ...auth, headers: auth.headers.map((h, n) => (n === i ? { ...h, ...p } : h)) } })
  }

  return (
    <form
      className="space-y-2.5"
      onSubmit={(e) => {
        e.preventDefault()
        if (problem) setStatus({ text: problem, bad: true })
        else onDone(complete())
      }}
    >
      {added && (
        <label className={label}>
          Preset
          <select
            className={field}
            value={preset}
            onChange={(e) => {
              setS(fromPreset(s.id, e.target.value))
              setStatus(null)
            }}
          >
            {MCP_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            <option value="">Other server</option>
          </select>
        </label>
      )}
      <label className={label}>
        Name
        <input className={field} value={s.name} placeholder={preset || 'Server name'} onChange={(e) => patch({ name: e.target.value })} />
      </label>
      <label className={label}>
        URL
        <input className={field} value={s.url} spellCheck={false} placeholder="https://host/mcp" onChange={(e) => patch({ url: e.target.value })} />
      </label>
      <label className={label}>
        Authentication
        <select className={field} value={auth.type} onChange={(e) => patch({ auth: BLANK_AUTH[e.target.value as Auth['type']] })}>
          <option value="none">None</option>
          <option value="bearer">Bearer token</option>
          <option value="basic">Basic (user name and password)</option>
          <option value="headers">Custom headers</option>
        </select>
      </label>
      {auth.type === 'bearer' && (
        <div className={label}>
          <label htmlFor="mcp-token">Token</label>
          <div className="flex items-center gap-1">
            <input id="mcp-token" {...secret} value={auth.token} onChange={(e) => patch({ auth: { ...auth, token: e.target.value } })} />
            {reveal}
          </div>
        </div>
      )}
      {auth.type === 'basic' && (
        <>
          <label className={label}>
            User name
            <input className={field} value={auth.user} autoComplete="off" spellCheck={false} onChange={(e) => patch({ auth: { ...auth, user: e.target.value } })} />
          </label>
          <div className={label}>
            <label htmlFor="mcp-password">Password</label>
            <div className="flex items-center gap-1">
              <input id="mcp-password" {...secret} value={auth.password} onChange={(e) => patch({ auth: { ...auth, password: e.target.value } })} />
              {reveal}
            </div>
          </div>
        </>
      )}
      {auth.type === 'headers' && (
        <fieldset className="space-y-1">
          <legend className="text-[11px] text-muted">Headers</legend>
          {auth.headers.map((h, i) => (
            <div key={i} className="flex items-center gap-1">
              <input className={`${field} font-mono`} aria-label={`Header ${i + 1} name`} placeholder="Name" spellCheck={false} autoComplete="off" value={h.name} onChange={(e) => setHeader(i, { name: e.target.value })} />
              <input {...secret} aria-label={`Header ${i + 1} value`} placeholder="Value" value={h.value} onChange={(e) => setHeader(i, { value: e.target.value })} />
              <button type="button" className={iconButton} aria-label={`Remove header ${i + 1}`} onClick={() => patch({ auth: { ...auth, headers: auth.headers.filter((_, n) => n !== i) } })}>
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div className="flex items-center gap-1">
            <button type="button" className={button} onClick={() => patch({ auth: { ...auth, headers: [...auth.headers, { name: '', value: '' }] } })}>Add header</button>
            {reveal}
          </div>
        </fieldset>
      )}
      <div className="rounded border border-line bg-raised px-2.5 py-2 text-[11px] space-y-1">
        <p className="font-medium">Before you add a server</p>
        <ul className="ai-advice space-y-0.5 text-muted">
          <li>Archboard calls the server straight from this browser. There is no Archboard server in between.</li>
          <li>
            So the server must accept browser requests (CORS) from <span className="font-mono break-words text-ink">{location.origin}</span>. If it
            refuses, it will not work here, and only the server's owner can change that.
          </li>
          <li>Remote HTTP servers only: no command (stdio) servers and no OAuth sign-in.</li>
          <li>The model chooses what to send, which can include details of your canvas. Add only servers you trust.</li>
          <li>Credentials are stored in this browser, unencrypted.</li>
        </ul>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={button} disabled={working || !!problem} onClick={() => void test()}>Test</button>
        <button type="submit" className={primary}>Save</button>
      </div>
      {status && <p role="status" className={`break-words ${status.bad ? 'text-danger' : 'text-muted'}`}>{status.text}</p>}
    </form>
  )
}
