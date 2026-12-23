import { useChat } from '@ai-sdk/react'
import { History, Settings, SquarePen, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../../core/store'
import { MAX_STEPS, type Mode } from '../agent'
import { DEFAULT_CONTEXT } from '../connectors'
import type { ChatMessage } from '../history'
import { recipes } from '../prompt'
import {
  canUndoTurn, deleteChat, openChat, pick, respond, retry, save, send, setMode, setTitle, titleOf, undoTurn, useAi,
  type Session, type Usage,
} from '../session'
import { useChips } from '../index'
import { Composer, type Draft } from './Composer'
import { ApprovalCard, Message, pendingIn } from './Messages'
import { ToolsMenu } from './Tools'
import { button, field, iconButton } from './ui'

const STARTERS = ['design-from-scratch', 'design-review', 'explain-diagram', 'interview-practice', 'failure-modes', 'database-schema']
const STARTER_LABELS: Record<string, string> = {
  'design-from-scratch': 'Design a system from scratch', 'design-review': 'Review this design', 'explain-diagram': 'Explain this diagram',
  'interview-practice': 'Practice a design interview', 'failure-modes': 'Find failure modes', 'database-schema': 'Design a database schema',
}

/** What was being typed, and which request to type has been answered; both outlive the tab being switched away. */
const drafts = new Map<string, Draft>()
let answered = 0

const short = (n: number) => (n < 1000 ? String(n) : n < 1e6 ? `${+(n / 1000).toFixed(1)}k` : `${+(n / 1e6).toFixed(1)}M`)
const usageText = (u: Usage, window: number) =>
  !u.input && !u.output ? ''
    : `${short(u.input)} in · ${short(u.output)} out · ${u.input ? Math.round((u.cached / u.input) * 100) : 0}% cached`
      + (u.context ? ` · ${short(u.context)}/${short(window)} context` : '')

export function ChatView({ session, onSettings }: { session: Session; onSettings: () => void }) {
  const { messages, status, error, stop } = useChat<ChatMessage>({ chat: session.chat, throttle: 60 })
  const mode = session.state((s) => s.mode)
  const usage = session.state((s) => s.usage)
  const turn = session.state((s) => s.turn)
  const failed = session.state((s) => s.failed)
  const connectors = useAi((s) => s.connectors) ?? []
  const picked = useAi((s) => s.picked)
  // Undo is only on offer while the canvas is as the assistant left it.
  useStore((s) => s.doc.elements)
  const [draft, setDraft] = useState<Draft>(() => drafts.get(session.docId) ?? { text: '' })
  useEffect(() => void drafts.set(session.docId, draft), [session.docId, draft])
  const typing = useChips((s) => s.typing)
  const [restore, setRestore] = useState<(() => void) | null>(null)
  const [said, setSaid] = useState('')
  const [listed, setListed] = useState(false)
  const title = session.state((s) => s.title)
  const updated = session.state((s) => s.updated)
  const past = session.state((s) => s.past)
  const chats = [...(messages.length ? [{ cacheKey: session.cacheKey, title, updated, messages }] : []), ...past]
    .sort((a, b) => b.updated - a.updated)
  const input = useRef<HTMLTextAreaElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)

  const busy = status === 'submitted' || status === 'streaming'
  const last = messages.at(-1)
  const pending = busy ? [] : pendingIn(last)
  const paused = status === 'ready' && !pending.length && last?.role === 'assistant' && last.metadata?.finishReason === 'tool-calls'

  useLayoutEffect(() => {
    const el = scroller.current
    if (el && atBottom.current) el.scrollTop = el.scrollHeight
  })

  // Only the end of a reply is announced, not every token.
  const asksExternal = pending.some((p) => p.external)
  const was = useRef(busy)
  useEffect(() => {
    if (was.current && !busy) {
      const waiting = asksExternal ? 'A tool call is waiting for your approval.' : 'Changes are waiting for your approval.'
      setSaid(pending.length ? waiting : status === 'error' ? '' : 'Reply finished.')
    }
    else if (busy) setSaid('')
    was.current = busy
  }, [busy, status, pending.length, asksExternal])

  useEffect(() => {
    if (!restore) return
    const timer = setTimeout(() => setRestore(null), 8000)
    return () => clearTimeout(timer)
  }, [restore])

  useEffect(() => {
    if (typing === answered) return
    // Later, after a closing palette or menu has given its focus back.
    const timer = setTimeout(() => {
      answered = typing
      input.current?.focus()
    })
    return () => clearTimeout(timer)
  }, [typing])

  const submit = (text: string, recipe: string | undefined, attached: string[]) => {
    atBottom.current = true
    setRestore(null)
    setListed(false)
    void send(session, text, { recipe, attached })
  }

  return (
    <>
      <div className="shrink-0 flex items-center gap-1 px-2 h-9 border-b border-line">
        <input
          aria-label="Chat name"
          placeholder="New chat"
          value={title ?? titleOf({ messages })}
          onChange={(e) => setTitle(session, e.target.value)}
          onBlur={() => {
            if (!title?.trim()) setTitle(session, undefined)
            void save(session)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== 'Escape') return
            e.preventDefault() // else Enter lands in the message box as a new line
            input.current?.focus()
          }}
          className={`${field} !h-6 !border-transparent hover:!border-line focus:!border-accent !bg-transparent font-medium`}
        />
        <button
          type="button"
          className={iconButton}
          aria-label="Chat history"
          title="Chat history"
          aria-expanded={listed}
          disabled={!listed && !chats.length}
          onClick={() => setListed(!listed)}
        >
          <History className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          className={iconButton}
          aria-label="New chat"
          title="New chat"
          disabled={busy || !messages.length}
          onClick={() => {
            openChat(session)
            setListed(false)
            input.current?.focus()
          }}
        >
          <SquarePen className="w-3.5 h-3.5" />
        </button>
        <button type="button" className={iconButton} aria-label="AI settings" title="AI settings" onClick={onSettings}>
          <Settings className="w-3.5 h-3.5" />
        </button>
      </div>

      {restore && (
        <div role="status" className="shrink-0 flex items-center justify-between gap-2 px-3 py-1.5 border-b border-line text-[11px]">
          <span>Chat deleted.</span>
          <button type="button" className={button} onClick={() => { restore(); setRestore(null) }}>Undo</button>
        </div>
      )}

      {listed && (
        <ul
          aria-label="Chats of this canvas"
          className="flex-1 min-h-0 overflow-y-auto p-2 space-y-0.5"
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.preventDefault()
            setListed(false)
            input.current?.focus()
          }}
        >
          {!chats.length && <li className="px-2 text-[11px] text-muted">No chats yet.</li>}
          {chats.map((c) => (
            <li key={c.cacheKey} className={`flex items-center gap-1 rounded pr-1 ${c.cacheKey === session.cacheKey ? 'bg-accent-soft' : 'hover:bg-raised'}`}>
              <button
                type="button"
                aria-current={c.cacheKey === session.cacheKey || undefined}
                disabled={busy && c.cacheKey !== session.cacheKey}
                onClick={() => {
                  openChat(session, c.cacheKey)
                  atBottom.current = true
                  setListed(false)
                  input.current?.focus()
                }}
                className="flex-1 min-w-0 px-2 py-1 text-left disabled:opacity-40"
              >
                <div className="truncate text-[12px]">{titleOf(c) || 'Untitled chat'}</div>
                <div className="text-[10px] text-muted">{new Date(c.updated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</div>
              </button>
              <button
                type="button"
                className={iconButton}
                aria-label={`Delete chat ${titleOf(c)}`}
                title="Delete chat"
                disabled={busy && c.cacheKey === session.cacheKey}
                onClick={() => {
                  const undo = deleteChat(session, c.cacheKey)
                  setRestore(() => undo)
                  input.current?.focus()
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div
        ref={scroller}
        tabIndex={0}
        role="log"
        aria-live="off"
        aria-label="Conversation"
        onScroll={(e) => {
          const el = e.currentTarget
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
        hidden={listed}
        className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-[12.5px]"
      >
        {!messages.length && (
          <div className="space-y-2">
            <p className="text-muted">Discuss a design, have it critiqued, practise an interview, or ask for diagrams to be built and edited.</p>
            {STARTERS.filter((name) => recipes.some((r) => r.name === name)).map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => { setDraft({ ...draft, recipe: name }); input.current?.focus() }}
                className="block w-full rounded border border-line px-2.5 py-1.5 text-left hover:bg-raised"
              >
                {STARTER_LABELS[name]}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => <Message key={m.id} message={m} />)}
        {failed.length > 0 && (
          <div role="status" className="rounded-md border border-danger/50 px-2.5 py-1.5 space-y-1 text-[11px] break-words">
            {failed.map((f, i) => <p key={i}>Going on without the MCP server {f.name}. {f.why}</p>)}
          </div>
        )}
        {status === 'submitted' && <p className="text-[11px] text-muted">Waiting for the model…</p>}
        {pending.length > 0 && (
          <ApprovalCard
            key={pending[0].approvalId}
            calls={pending}
            onAnswer={(approved, reason, auto) => {
              if (auto) setMode(session, 'auto')
              atBottom.current = true
              input.current?.focus()
              void respond(session, pending.map((p) => p.approvalId), approved, reason)
            }}
          />
        )}
        {error && (
          <div role="alert" className="rounded-md border border-danger/50 px-2.5 py-2 space-y-1.5">
            <p className="break-words">{error.message}</p>
            <div className="flex gap-1.5">
              <button type="button" className={button} onClick={() => void retry(session)}>Retry</button>
              <button type="button" className={button} onClick={onSettings}>Settings</button>
            </div>
          </div>
        )}
        {paused && (
          <div className="flex items-center gap-2 text-[11px] text-muted">
            <span>Paused after {MAX_STEPS} steps.</span>
            <button type="button" className={button} onClick={() => submit('Continue.', undefined, [])}>Continue</button>
          </div>
        )}
        {!busy && !pending.length && canUndoTurn(turn) && (
          <button type="button" className={button} onClick={() => undoTurn(session)}>Undo changes</button>
        )}
      </div>

      <div role="status" aria-live="polite" className="sr-only">{said}</div>

      <Composer
        draft={draft}
        setDraft={setDraft}
        busy={busy}
        inputRef={input}
        onSend={submit}
        onStop={() => void stop()}
        footer={usageText(usage, connectors.find((c) => c.id === picked?.connectorId)?.contextWindow ?? DEFAULT_CONTEXT)}
        controls={
          <>
            <ToolsMenu session={session} />
            <select
              aria-label="Model"
              value={picked ? `${picked.connectorId}\n${picked.model}` : ''}
              onChange={(e) => {
                const [connectorId, model] = e.target.value.split('\n')
                pick({ connectorId, model })
              }}
              className="flex-1 min-w-0 h-6 rounded border border-line bg-raised px-1 text-[11px]"
            >
              {!picked && <option value="">No model</option>}
              {connectors.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {c.models.map((m) => <option key={m} value={`${c.id}\n${m}`}>{m}</option>)}
                </optgroup>
              ))}
            </select>
            <div role="group" aria-label="Edit mode" className="flex shrink-0 rounded border border-line bg-raised p-px">
              {(['ask', 'auto'] satisfies Mode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={mode === m}
                  title={m === 'ask' ? 'Ask before changing the canvas or running a tool that may change things' : 'Change the canvas and run tools without asking'}
                  onClick={() => setMode(session, m)}
                  className={`h-5 px-1.5 rounded text-[11px] font-medium capitalize ${
                    mode === m ? (m === 'auto' ? 'bg-accent-soft text-accent' : 'bg-panel text-ink') : 'text-muted hover:text-ink'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </>
        }
      />
    </>
  )
}
