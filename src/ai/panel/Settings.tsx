import { ArrowLeft, Eye, EyeOff, Pencil, Trash2, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { newId } from '../../core/store'
import { baseOf, DEFAULT_CONTEXT, isCompatible, isLocal, listModels, PRESETS, PROVIDERS, type Connector, type ProviderType } from '../connectors'
import { explain } from '../errors'
import { testConnection } from '../providers'
import { setConnectors, useAi } from '../session'
import { Servers } from './Servers'
import { button, field, iconButton, primary } from './ui'

const blank = (): Connector => ({ id: newId(), name: '', type: 'anthropic', apiKey: '', baseURL: '', models: [] })
const choiceOf = (c: Connector) =>
  c.type === 'openai-compatible' && PRESETS.some((p) => p.baseURL === c.baseURL) ? `preset:${PRESETS.find((p) => p.baseURL === c.baseURL)!.name}` : c.type

/** The connectors, and the form for one. With none yet, the form is the whole thing. */
export function Settings({ onClose }: { onClose: () => void }) {
  const connectors = useAi((s) => s.connectors) ?? []
  const [chosen, setDraft] = useState<Connector | null>(null)
  const [first] = useState(blank)
  const draft = chosen ?? (connectors.length ? null : first)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [serverOpen, setServerOpen] = useState(false)

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3 text-[12px]">
      {/* Hidden, not removed, while a server is edited: a half-typed model form stays. */}
      <div hidden={serverOpen} className="space-y-3">
      <div className="flex items-center gap-1">
        {connectors.length > 0 && (
          <button type="button" className={iconButton} aria-label={draft ? 'Back to connectors' : 'Back to chat'} onClick={draft ? () => setDraft(null) : onClose}>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        )}
        <h2 className="text-[11px] font-semibold uppercase tracking-wide">{connectors.length ? 'AI connectors' : 'Connect a model'}</h2>
      </div>

      {draft ? (
        <Form
          key={draft.id}
          initial={draft}
          onDone={(saved) => {
            const added = !connectors.some((c) => c.id === saved.id)
            void setConnectors(
              added ? [...connectors, saved] : connectors.map((c) => (c.id === saved.id ? saved : c)),
              added ? { connectorId: saved.id, model: saved.models[0] } : useAi.getState().picked,
            )
            setDraft(null)
            onClose()
          }}
        />
      ) : (
        <>
          <ul className="space-y-1">
            {connectors.map((c) => (
              <li key={c.id} className="flex items-center gap-1 rounded border border-line px-2 py-1">
                <div className="flex-1 min-w-0">
                  <div className="truncate font-medium">{c.name}</div>
                  <div className="truncate text-[11px] text-muted">{PROVIDERS[c.type].label} · {c.models.join(', ')}</div>
                </div>
                {deleting === c.id ? (
                  <button
                    type="button"
                    autoFocus
                    onBlur={() => setDeleting(null)}
                    className={`${button} !text-danger`}
                    onClick={() => void setConnectors(connectors.filter((x) => x.id !== c.id))}
                  >
                    Delete with key
                  </button>
                ) : (
                  <>
                    <button type="button" className={iconButton} aria-label={`Edit ${c.name}`} onClick={() => setDraft(c)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" className={iconButton} aria-label={`Delete ${c.name}`} onClick={() => setDeleting(c.id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className={button} onClick={() => setDraft(blank())}>Add connector</button>
        </>
      )}
      </div>
      {/* Below the model form on first use, so it does not get in the way; hidden while a connector is edited. */}
      {!chosen && <Servers onEditing={setServerOpen} />}
    </div>
  )
}

function Form({ initial, onDone }: { initial: Connector; onDone: (c: Connector) => void }) {
  const [c, setC] = useState(initial)
  const [choice, setChoice] = useState(() => choiceOf(initial))
  const [show, setShow] = useState(false)
  const [model, setModel] = useState('')
  const [found, setFound] = useState<string[]>([])
  // Our own list: under a <datalist> the browser's autofill popup takes over.
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(-1)
  const modelInput = useRef<HTMLInputElement>(null)
  const options = found.filter((m) => !c.models.includes(m) && m.toLowerCase().includes(model.trim().toLowerCase()))
  const listed = open && options.length > 0
  const [status, setStatus] = useState<{ text: string; bad?: boolean } | null>(null)
  const [working, setWorking] = useState(false)

  const preset = choice.startsWith('preset:') ? choice.slice(7) : ''
  const local = isLocal(c.baseURL)
  const patch = (p: Partial<Connector>) => { setC((old) => ({ ...old, ...p })); setStatus(null) }
  /** What would be saved: a model still in its input counts. */
  const complete = (): Connector => {
    const typed = model.trim()
    return {
      ...c,
      name: c.name.trim() || preset || PROVIDERS[c.type].label,
      apiKey: c.apiKey.trim(),
      baseURL: isCompatible(c.type) ? c.baseURL.trim() : '',
      models: typed && !c.models.includes(typed) ? [...c.models, typed] : c.models,
      contextWindow: c.contextWindow || undefined,
    }
  }
  const problem =
    isCompatible(c.type) && !/^https?:\/\/.+/i.test(c.baseURL.trim()) ? 'Enter the base URL.'
    : isCompatible(c.type) && /^http:\/\//i.test(c.baseURL.trim()) && !local ? 'Only localhost can be reached over http.'
    : !c.apiKey.trim() && !local ? 'Enter the API key.'
    : ''

  const addModel = (id = model.trim()) => {
    if (id && !c.models.includes(id)) patch({ models: [...c.models, id] })
    setModel('')
    setAt(-1)
  }
  const run = async (label: string, work: () => Promise<string>) => {
    setWorking(true)
    setStatus({ text: label })
    try {
      setStatus({ text: await work() })
    } catch (error) {
      setStatus({ text: explain(error, complete()), bad: true })
    }
    setWorking(false)
  }

  const label = 'block space-y-1 text-[11px] text-muted'
  return (
    <form
      className="space-y-2.5"
      onSubmit={(e) => {
        e.preventDefault()
        const next = complete()
        if (problem || !next.models.length) setStatus({ text: problem || 'Add at least one model.', bad: true })
        else onDone(next)
      }}
    >
      <label className={label}>
        Provider
        <select
          className={field}
          value={choice}
          onChange={(e) => {
            const value = e.target.value
            setChoice(value)
            const p = PRESETS.find((x) => `preset:${x.name}` === value)
            patch(p ? { type: 'openai-compatible', baseURL: p.baseURL, models: [] } : { type: value as ProviderType, baseURL: '', models: [] })
            setFound([])
          }}
        >
          {(['anthropic', 'openai', 'google', 'openrouter'] as const).map((t) => <option key={t} value={t}>{PROVIDERS[t].label}</option>)}
          {PRESETS.map((p) => <option key={p.name} value={`preset:${p.name}`}>{p.name}</option>)}
          {(['openai-compatible', 'anthropic-compatible'] as const).map((t) => <option key={t} value={t}>{PROVIDERS[t].label}</option>)}
        </select>
      </label>
      <label className={label}>
        Name
        <input className={field} value={c.name} placeholder={preset || PROVIDERS[c.type].label} onChange={(e) => patch({ name: e.target.value })} />
      </label>
      {isCompatible(c.type) && (
        <label className={label}>
          Base URL
          <input className={field} value={c.baseURL} spellCheck={false} placeholder="https://host/v1" onChange={(e) => patch({ baseURL: e.target.value })} />
        </label>
      )}
      <div className={label}>
        <label htmlFor="ai-key">API key{local ? ' (optional)' : ''}</label>
        <div className="flex items-center gap-1">
          <input
            id="ai-key"
            className={`${field} font-mono`}
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            spellCheck={false}
            value={c.apiKey}
            onChange={(e) => patch({ apiKey: e.target.value })}
          />
          <button type="button" className={iconButton} aria-label={show ? 'Hide key' : 'Show key'} aria-pressed={show} onClick={() => setShow(!show)}>
            {show ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
      <div className={label}>
        <label htmlFor="ai-model">Models</label>
        {c.models.length > 0 && (
          <ul className="flex flex-wrap gap-1">
            {c.models.map((m) => (
              <li key={m} className="flex items-center gap-1 h-5 pl-1.5 rounded border border-line bg-raised font-mono text-ink">
                {m}
                <button type="button" aria-label={`Remove ${m}`} className={`${iconButton} !h-4 !w-4`} onClick={() => patch({ models: c.models.filter((x) => x !== m) })}>
                  <X className="w-3 h-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-1">
          <div className="relative flex-1 min-w-0">
            <input
              id="ai-model"
              ref={modelInput}
              role="combobox"
              aria-expanded={listed}
              aria-controls="ai-model-list"
              aria-activedescendant={listed && at >= 0 ? `ai-model-option-${at}` : undefined}
              autoComplete="off"
              className={field}
              value={model}
              spellCheck={false}
              placeholder="Model id"
              onFocus={() => setOpen(true)}
              onClick={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onChange={(e) => { setModel(e.target.value); setOpen(true); setAt(-1) }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault()
                  setOpen(true)
                  if (options.length) setAt((i) => (i < 0 && e.key === 'ArrowUp' ? options.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length))
                } else if (e.key === 'Enter') {
                  const id = (listed && options[at]) || model.trim()
                  if (!id) return
                  e.preventDefault()
                  addModel(id)
                } else if (e.key === 'Escape' && listed) {
                  e.preventDefault()
                  setOpen(false)
                }
              }}
            />
            {listed && (
              <ul id="ai-model-list" role="listbox" aria-label="Models from the provider" className="absolute z-10 left-0 right-0 top-full mt-1 max-h-40 overflow-y-auto rounded border border-line bg-panel py-1">
                {options.map((m, i) => (
                  <li
                    key={m}
                    id={`ai-model-option-${i}`}
                    role="option"
                    aria-selected={i === at}
                    ref={(el) => { if (i === at) el?.scrollIntoView({ block: 'nearest' }) }}
                    // Keeps the focus, so the list stays for the next pick.
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => addModel(m)}
                    className={`cursor-pointer truncate px-2 py-1 font-mono text-[11px] text-ink ${i === at ? 'bg-accent-soft' : 'hover:bg-raised'}`}
                  >
                    {m}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className={button} disabled={!model.trim()} onClick={() => addModel()}>Add</button>
        </div>
      </div>
      <label className={label}>
        Context window (tokens)
        <input
          className={field}
          type="number"
          min={8000}
          value={c.contextWindow ?? ''}
          placeholder={`${DEFAULT_CONTEXT} (default)`}
          onChange={(e) => patch({ contextWindow: e.target.value ? Number(e.target.value) : undefined })}
        />
        <span className="block">Older messages are left out of requests as a chat nears this.</span>
      </label>
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className={button}
          disabled={working || !!problem}
          onClick={() => void run('Loading models…', async () => {
            const ids = await listModels(complete())
            setFound(ids)
            modelInput.current?.focus()
            return ids.length ? `${ids.length} models. Pick from the Models field.` : 'The provider listed no models. Type the id.'
          })}
        >
          Load models
        </button>
        <button
          type="button"
          className={button}
          disabled={working || !!problem || !complete().models.length}
          onClick={() => void run('Testing…', async () => {
            const next = complete()
            await testConnection(next, next.models.at(-1)!)
            return `Connected: ${next.models.at(-1)} answered.`
          })}
        >
          Test connection
        </button>
        <button type="submit" className={primary}>Save</button>
      </div>
      {status && <p role="status" className={`break-words ${status.bad ? 'text-danger' : 'text-muted'}`}>{status.text}</p>}
      <p className="text-[11px] text-muted">
        The key is stored unencrypted in this browser. Your messages and what is read from the canvas go straight to {baseOf(c) || 'the address above'}.
        MCP servers you add get what the model sends to their tools. Archboard has no server.
      </p>
    </form>
  )
}
