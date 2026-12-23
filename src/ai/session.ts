/** The chats of each canvas: the open one, the earlier ones, approval mode, token usage, and the changes of the current turn. */
import { Chat } from '@ai-sdk/react'
import {
  DirectChatTransport, dynamicTool, jsonSchema, lastAssistantMessageIsCompleteWithApprovalResponses, type ChatTransport,
  type LanguageModel, type LanguageModelUsage, type ToolSet,
} from 'ai'
import { get as read, set as write } from 'idb-keyval'
import { create } from 'zustand'
import { change, newId, useStore } from '../core/store'
import type { Doc } from '../core/types'
import { docKey, kv } from '../io'
import { buildAgent, cachingFor, type Mode } from './agent'
import { loadConnectors, saveConnectors, type Connector } from './connectors'
import { explain } from './errors'
import { canvasContext, settle, type ChatMessage } from './history'
import { dropStale, externalTools, loadServers, storeServers, type External, type McpServer, type Unavailable } from './mcp'
import { recipes } from './prompt'
import { createModel } from './providers'
import { makeTools } from './tools'

// ---- connectors and the chosen model ----

export interface Picked { connectorId: string; model: string }
const PICKED = 'archboard-ai-model'
const storedPick = (): Picked | null => {
  try {
    return JSON.parse(localStorage.getItem(PICKED) ?? 'null') as Picked | null
  } catch {
    return null
  }
}

export const useAi = create<{ connectors: Connector[] | null; picked: Picked | null; servers: McpServer[] }>()(() => ({ connectors: null, picked: null, servers: [] }))

/** The stored choice, or else the first model there is. */
function validPick(list: Connector[], wanted: Picked | null): Picked | null {
  const own = list.find((c) => c.id === wanted?.connectorId)
  if (own && wanted && own.models.includes(wanted.model)) return wanted
  const first = own?.models.length ? own : list.find((c) => c.models.length)
  return first ? { connectorId: first.id, model: first.models[0] } : null
}

export function pick(picked: Picked) {
  localStorage.setItem(PICKED, JSON.stringify(picked))
  useAi.setState({ picked })
}
export async function setConnectors(connectors: Connector[], wanted = useAi.getState().picked) {
  await saveConnectors(connectors)
  useAi.setState({ connectors, picked: validPick(connectors, wanted) })
}
export async function loadSettings() {
  const [connectors, servers] = await Promise.all([loadConnectors(), loadServers()])
  useAi.setState({ connectors, servers, picked: validPick(connectors, storedPick()) })
}
/** MCP servers, for every chat. A changed or deleted one loses its connection. */
export async function setServers(servers: McpServer[]) {
  await storeServers(servers)
  dropStale(servers)
  useAi.setState({ servers })
}

export function selected(): { connector: Connector; model: string } | null {
  const { connectors, picked } = useAi.getState()
  const connector = connectors?.find((c) => c.id === picked?.connectorId)
  return connector && picked ? { connector, model: picked.model } : null
}

// ---- sessions ----

/** Totals of a chat; `context` is what the last request and reply filled. */
export interface Usage { input: number; output: number; cached: number; context?: number }
const noUsage: Usage = { input: 0, output: 0, cached: 0 }
type Content = Pick<Doc, 'elements' | 'files' | 'name'>
/** The canvas before and after what the assistant did since the last message. `broken` once someone else edited in between. */
export interface Turn { before: Content; after: Content; broken: boolean }

/** One conversation. `cacheKey` is random per chat: its id, and OpenAI's cache key. */
export interface SavedChat {
  cacheKey: string; title?: string; updated: number; messages: ChatMessage[]; usage: Usage
  /** MCP servers (their ids) and tools (`serverId/tool`) switched off. Everything else is on. */
  off?: string[]
}

/** `title`, `updated`, `usage` and `off` belong to the open chat; `past` is every other one. */
export interface SessionState {
  mode: Mode; usage: Usage; turn: Turn | null; title?: string; updated: number; past: SavedChat[]; off: string[]
  /** MCP servers the last request had to go without. */
  failed: Unavailable[]
}
export interface Session {
  docId: string
  chat: Chat<ChatMessage>
  /** Of the open chat. */
  cacheKey: string
  state: ReturnType<typeof makeState>
}
/** What a canvas has in the database. Never a key, never part of the document. */
export interface ChatRecord extends SavedChat { mode: Mode; past?: SavedChat[] }

const makeState = (initial: SessionState) => create<SessionState>()(() => initial)

export const chatRecordKey = (docId: string) => `chat:${docId}`
const content = (): Content => {
  const { elements, files, name } = useStore.getState().doc
  return { elements, files, name }
}
const same = (a: Content, b: Content) => a.elements === b.elements && a.files === b.files && a.name === b.name

const openOne = (s: Session): SavedChat => {
  const { title, updated, usage, off } = s.state.getState()
  return { cacheKey: s.cacheKey, title, updated, usage, messages: s.chat.messages, ...(off.length && { off }) }
}
// ponytail: every save rewrites all of a canvas's chats; one database entry per chat if histories get large.
export const record = (s: Session): ChatRecord => ({ ...openOne(s), mode: s.state.getState().mode, past: s.state.getState().past })

export async function save(s: Session) {
  // A deleted canvas takes its chat with it; a late reply must not bring it back.
  if ((await read(docKey(s.docId), kv)) === undefined) return
  await write(chatRecordKey(s.docId), record(s), kv)
}

export function canUndoTurn(turn: Turn | null): boolean {
  return !!turn && !turn.broken && same(turn.after, content()) && !same(turn.before, turn.after)
}
/** Takes back everything the last turn changed, as one step that can itself be undone. */
export function undoTurn(s: Session) {
  const { turn } = s.state.getState()
  if (!canUndoTurn(turn)) return
  change(() => turn!.before)
  s.state.setState({ turn: null })
}

/** Waits out a drag, then runs a change and remembers what it did. */
export function guardFor(docId: string, state: Session['state']) {
  return async (run: () => unknown) => {
    while (useStore.getState().gesture) await new Promise((r) => setTimeout(r, 100))
    if (useStore.getState().doc.id !== docId) throw new Error('The user switched to another canvas. Nothing was changed.')
    const before = content(), turn = state.getState().turn
    const next: Turn = turn ? { ...turn, broken: turn.broken || !same(turn.after, before) } : { before, after: before, broken: false }
    state.setState({ turn: next })
    try {
      return await run()
    } finally {
      state.setState({ turn: { ...state.getState().turn!, after: content() } })
    }
  }
}

/**
 * A call approved in an earlier request whose tool has since been switched off, deleted or lost: without a stand-in it
 * would get no result, and providers refuse such a history. A name that now means another tool must not run either.
 */
function standIns(tools: ToolSet, external: External, last: ChatMessage | undefined) {
  for (const part of last?.role === 'assistant' ? last.parts : []) {
    if (part.type !== 'dynamic-tool' || part.state !== 'approval-responded' || !part.approval.approved) continue
    const asked = part.toolMetadata, now = external.info.get(part.toolName)
    if (now && now.serverId === asked?.serverId && now.tool === asked?.tool) continue
    external.info.delete(part.toolName)
    tools[part.toolName] = dynamicTool({
      inputSchema: jsonSchema({ type: 'object' }),
      metadata: asked,
      execute: () => { throw new Error('Not run: this tool is switched off or no longer available.') },
    })
  }
  return tools
}

/** The transport of a session. `model` is replaced in tests. */
export function transportFor(
  s: Pick<Session, 'docId' | 'state' | 'cacheKey'>,
  model?: () => LanguageModel,
): ChatTransport<ChatMessage> {
  return {
    async sendMessages(options) {
      const choice = selected()
      if (!choice && !model) throw new Error('Add a model in AI settings first.')
      const connector = choice?.connector
      try {
        s.state.setState({ failed: [] })
        const external = await externalTools(useAi.getState().servers, new Set(s.state.getState().off), options.abortSignal)
        s.state.setState({ failed: external.failed })
        const agent = buildAgent({
          model: model ? model() : await createModel(connector!, choice!.model),
          tools: standIns({ ...makeTools({ guard: guardFor(s.docId, s.state) }), ...external.tools }, external, options.messages.at(-1)),
          external: external.info,
          externalTokens: external.tokens,
          caching: cachingFor(connector ?? { type: 'openai' }, choice?.model ?? '', s.cacheKey),
          contextWindow: connector?.contextWindow,
          mode: () => s.state.getState().mode,
          onUsage: (u) => addUsage(s.state, u),
        })
        return await new DirectChatTransport<never, never, never, never, never>({
          agent: agent as never,
          sendReasoning: true,
          onError: (error: unknown) => explain(error, connector),
          // Tool errors are ours and tell the model what to correct.
          redactToolErrors: false,
          generateMessageId: newId,
          messageMetadata: (({ part }: { part: { type: string; finishReason?: string } }) =>
            part.type === 'finish' ? { finishReason: part.finishReason } : undefined) as never,
        }).sendMessages(options as never)
      } catch (error) {
        // Stopped while connecting: the chat takes this as a stop, not as a failure.
        if (options.abortSignal?.aborted) throw error
        throw new Error(explain(error, connector))
      }
    },
    reconnectToStream: async () => null,
  }
}

function addUsage(state: Session['state'], u: LanguageModelUsage) {
  const { usage } = state.getState()
  state.setState({
    usage: {
      input: usage.input + (u.inputTokens ?? 0),
      output: usage.output + (u.outputTokens ?? 0),
      cached: usage.cached + (u.inputTokenDetails?.cacheReadTokens ?? 0),
      context: (u.inputTokens ?? 0) + (u.outputTokens ?? 0),
    },
  })
}

export function createSession(docId: string, stored?: ChatRecord, model?: () => LanguageModel): Session {
  const state = makeState({
    mode: stored?.mode === 'auto' ? 'auto' : 'ask', usage: stored?.usage ?? noUsage, turn: null,
    title: stored?.title, updated: stored?.updated ?? Date.now(), past: stored?.past ?? [], off: stored?.off ?? [], failed: [],
  })
  // The transport reads the session itself, so another chat's cache key is picked up.
  const s = { docId, state, cacheKey: stored?.cacheKey ?? newId() } as Session
  s.chat = new Chat<ChatMessage>({
    id: docId,
    messages: stored?.messages ?? [],
    transport: transportFor(s, model),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    onFinish: () => void save(s),
  })
  return s
}

const sessions = new Map<string, Promise<Session>>()
export function openSession(docId: string): Promise<Session> {
  let s = sessions.get(docId)
  if (!s) {
    s = read<ChatRecord>(chatRecordKey(docId), kv).then((stored) => {
      const session = createSession(docId, stored)
      // Kept up to date while a reply streams, so a reload loses at most a second.
      let timer: ReturnType<typeof setTimeout> | undefined
      session.chat['~registerMessagesCallback'](() => {
        timer ??= setTimeout(() => {
          timer = undefined
          void save(session)
        }, 500)
      })
      return session
    })
    sessions.set(docId, s)
  }
  return s
}

// A reply belongs to its canvas: leaving it stops the stream.
useStore.subscribe((s, before) => {
  if (s.doc.id !== before.doc.id) void sessions.get(before.doc.id)?.then((x) => x.chat.stop())
})

// ---- what the panel does ----

export function send(s: Session, text: string, opts: { recipe?: string; attached?: string[] } = {}) {
  const attached = opts.attached ?? []
  const recipe = recipes.find((r) => r.name === opts.recipe)
  s.chat.messages = settle(s.chat.messages)
  s.state.setState({ turn: null, updated: Date.now() })
  s.chat.clearError()
  return s.chat.sendMessage({
    parts: [
      { type: 'text', text: canvasContext(attached) },
      ...(recipe ? [{ type: 'text' as const, text: `<recipe name="${recipe.name}">\n${recipe.body}\n</recipe>` }] : []),
      { type: 'text', text: text || `Follow the ${recipe?.name} recipe.` },
    ],
    metadata: { text, attached: attached.length, recipe: recipe?.name },
  })
}

/** After a failure: goes on from the tool results there are, else asks again. */
export function retry(s: Session) {
  s.chat.messages = settle(s.chat.messages)
  s.chat.clearError()
  const last = s.chat.messages.at(-1)
  const ran = last?.role === 'assistant' && last.parts.some((p) => 'toolCallId' in p)
  return ran ? s.chat.sendMessage() : s.chat.regenerate()
}

export async function respond(s: Session, approvalIds: string[], approved: boolean, reason?: string) {
  const why = approved ? undefined : `The user rejected this.${reason ? ` Their reason: ${reason}` : ''}`
  for (const id of approvalIds) await s.chat.addToolApprovalResponse({ id, approved, reason: why })
}

/** Switches an MCP server or tool off or on for the open chat, from its next request. */
export function setOff(s: Session, key: string, off: boolean) {
  const rest = s.state.getState().off.filter((k) => k !== key)
  s.state.setState({ off: off ? [...rest, key] : rest })
  void save(s)
}

export function setMode(s: Session, mode: Mode) {
  s.state.setState({ mode })
  void save(s)
}

/** Opens an earlier chat, or a new one without an id. The one that was open joins the earlier ones. Not while a reply streams. */
export function openChat(s: Session, id?: string) {
  if (id === s.cacheKey) return
  const { past } = s.state.getState()
  const next: SavedChat = past.find((c) => c.cacheKey === id) ?? { cacheKey: newId(), updated: Date.now(), messages: [], usage: noUsage }
  const old = openOne(s)
  s.chat.clearError()
  s.chat.messages = next.messages
  s.cacheKey = next.cacheKey
  s.state.setState({
    title: next.title, updated: next.updated, usage: next.usage, turn: null, off: next.off ?? [], failed: [],
    past: [...(old.messages.length ? [old] : []), ...past.filter((c) => c !== next)],
  })
  void save(s)
}

/** Removes a chat and returns how to get it back, into the earlier ones. */
export function deleteChat(s: Session, id: string): () => void {
  if (id === s.cacheKey) openChat(s)
  const gone = s.state.getState().past.find((c) => c.cacheKey === id)
  if (gone) s.state.setState({ past: s.state.getState().past.filter((c) => c !== gone) })
  void save(s)
  return () => {
    if (!gone) return
    s.state.setState({ past: [gone, ...s.state.getState().past] })
    void save(s)
  }
}

/** As typed; blank means the chat goes by how it began. */
export function setTitle(s: Session, title: string | undefined) {
  s.state.setState({ title })
}

/** The name shown for a chat: the user's, else how it began. */
export function titleOf(chat: Pick<SavedChat, 'title' | 'messages'>): string {
  const first = chat.messages.find((m) => m.role === 'user')?.metadata
  return chat.title?.trim() || (first?.text || (first?.recipe ? `/${first.recipe}` : '')).slice(0, 60)
}
