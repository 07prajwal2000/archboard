import { simulateReadableStream } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { beforeEach, expect, test, vi } from 'vitest'
import { addElements, byId, elements, updateElements } from '../core/commands'
import { emptyDoc, loadDoc, setSelection, undo, useStore } from '../core/store'
import type { LineElement } from '../core/types'
import { db } from '../io/idb.fake'
import { approvalFor, cachingFor, fit, markLast } from './agent'
import { explain } from './errors'
import { canvasContext, settle, type ChatMessage } from './history'
import { recipes, SYSTEM_PROMPT } from './prompt'
import { canUndoTurn, chatRecordKey, createSession, deleteChat, openChat, respond, save, send, setMode, setTitle, titleOf, undoTurn, useAi, type ChatRecord, type Session } from './session'
import { freeOffset, makeTools } from './tools'

vi.mock('idb-keyval', () => import('../io/idb.fake'))

const KEY = 'sk-test-SECRET-1234567890'
const connector = { id: 'c', name: 'DeepSeek', type: 'openai-compatible' as const, apiKey: KEY, baseURL: 'https://api.deepseek.com', models: ['m'] }

beforeEach(() => {
  loadDoc(emptyDoc())
  db.clear()
  db.set(`doc:${useStore.getState().doc.id}`, {})
  useAi.setState({ connectors: [connector], picked: { connectorId: 'c', model: 'm' } })
})

// ---- a model that replays a script ----

type Reply = { text: string } | { calls: [name: string, input: unknown][] } | { error: unknown }
const usage = { inputTokens: { total: 100, noCache: 40, cacheRead: 60, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } }
let callId = 0

function mock(...script: Reply[]) {
  const model = new MockLanguageModelV4({
    doStream: async () => {
      const reply = script.shift() ?? { text: 'Done.' }
      if ('error' in reply) throw reply.error
      const chunks = 'text' in reply
        ? [{ type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: reply.text }, { type: 'text-end', id: 't' }]
        : reply.calls.map(([toolName, input]) => ({ type: 'tool-call', toolCallId: `call${++callId}`, toolName, input: JSON.stringify(input) }))
      const finishReason = { unified: 'text' in reply ? 'stop' : 'tool-calls', raw: undefined }
      return { stream: simulateReadableStream({ chunks: [...chunks, { type: 'finish', finishReason, usage }] as never[], chunkDelayInMs: null }) }
    },
  })
  return model
}

const session = (model: MockLanguageModelV4) => createSession(useStore.getState().doc.id, undefined, () => model)
const idle = (s: Session) => vi.waitFor(() => {
  expect(s.chat.status).toBe('ready')
})
const pendingIds = (s: Session) => s.chat.lastMessage!.parts.flatMap((p) => ('state' in p && p.state === 'approval-requested' ? [(p as { approval: { id: string } }).approval.id] : []))

const diagram = ['add_elements', { elements: [
  { id: 'api', catalog: 'compute.service', text: 'API' },
  { id: 'db', catalog: 'data.postgres' },
  { type: 'arrow', from: 'api', to: 'db', text: 'SQL' },
] }] as [string, unknown]

// ---- approval ----

test('only tools that change the canvas ask, and only in Ask mode', () => {
  const names = Object.keys(makeTools({ guard: async (run) => run() }))
  const asks = names.filter((n) => approvalFor(n, 'ask'))
  expect(asks.sort()).toEqual(['add_elements', 'auto_layout', 'connect', 'delete_elements', 'draw_mermaid', 'import_openapi', 'import_sql', 'insert_catalog_item', 'insert_cloud_icon', 'update_elements'])
  expect(names.filter((n) => approvalFor(n, 'auto'))).toEqual([])
  expect(names).not.toContain('undo')
})

test('nothing changes until approved, and a rejection reaches the model with its reason', async () => {
  const model = mock({ calls: [diagram] }, { text: 'Understood.' })
  const s = session(model)
  await send(s, 'draw')
  await idle(s)
  expect(elements()).toEqual([])
  await respond(s, pendingIds(s), false, 'use MySQL')
  await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(2))
  await idle(s)
  expect(elements()).toEqual([])
  expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain('use MySQL')
})

test('approval applies the batch in order, and undo takes back the whole turn', async () => {
  const [own] = addElements([{ type: 'rect', x: 0, y: 0 }])
  const s = session(mock(
    { calls: [diagram] },
    { calls: [['update_elements', { updates: [{ id: 'db', text: 'Orders DB' }] }]] },
    { text: 'Done.' },
  ))
  await send(s, 'draw')
  await idle(s)
  await respond(s, pendingIds(s), true)
  await vi.waitFor(() => expect(pendingIds(s)).toHaveLength(1))
  await idle(s)
  setMode(s, 'auto')
  await respond(s, pendingIds(s), true)
  await vi.waitFor(() => expect((byId('db') as { text: string } | undefined)?.text).toBe('Orders DB'))
  await idle(s)
  expect(elements()).toHaveLength(4)
  expect(canUndoTurn(s.state.getState().turn)).toBe(true)
  undoTurn(s)
  expect(elements().map((e) => e.id)).toEqual([own])
  // It is one step of the ordinary history, so it can be taken back too.
  undo()
  expect(elements()).toHaveLength(4)
})

test('a turn cannot be undone once the user has edited', async () => {
  const s = session(mock({ calls: [diagram] }))
  setMode(s, 'auto')
  await send(s, 'draw')
  await idle(s)
  expect(canUndoTurn(s.state.getState().turn)).toBe(true)
  updateElements({ api: { x: 999 } })
  expect(canUndoTurn(s.state.getState().turn)).toBe(false)
})

// ---- tools ----

test('arrows bind by id, catalog ids fill in the component, and new things avoid old ones', async () => {
  addElements([{ type: 'rect', x: -200, y: -100, w: 500, h: 300 }])
  const s = session(mock({ calls: [diagram] }))
  setMode(s, 'auto')
  await send(s, 'draw')
  await idle(s)
  const api = byId('api')!, database = byId('db')!, arrow = elements().find((e) => e.type === 'arrow') as LineElement
  expect(api).toMatchObject({ type: 'node', text: 'API', icon: 'lucide:server' })
  expect(database).toMatchObject({ type: 'node', kind: 'postgres', text: 'PostgreSQL' })
  expect([arrow.start!.elementId, arrow.end!.elementId]).toEqual(['api', 'db'])
  expect(database.x).toBeGreaterThan(api.x + api.w)
  const old = elements()[0]
  for (const e of [api, database]) {
    const apart = e.x >= old.x + old.w || e.x + e.w <= old.x || e.y >= old.y + old.h || e.y + e.h <= old.y
    expect(apart).toBe(true)
  }
})

test('a reused id is renamed, and the call\'s own arrows follow the new element', async () => {
  addElements([{ id: 'api', type: 'node', text: 'Old' }])
  const s = session(mock({ calls: [diagram] }))
  setMode(s, 'auto')
  await send(s, 'draw')
  await idle(s)
  expect(byId('api')).toMatchObject({ text: 'Old' })
  expect(byId('api-2')).toMatchObject({ text: 'API' })
  expect((elements().find((e) => e.type === 'arrow') as LineElement).start!.elementId).toBe('api-2')
})

test('a box across a new frame\'s edge is moved out, or the frame grows around it', async () => {
  const s = session(mock({ calls: [['add_elements', { elements: [
    { id: 'vpc', type: 'frame', name: 'VPC', x: 200, y: 0, w: 400, h: 300 },
    { id: 'out', type: 'rect', x: 80, y: 100, w: 160, h: 60 },
    { id: 'in', type: 'rect', x: 500, y: 100, w: 160, h: 60 },
  ] }]] }))
  setMode(s, 'auto')
  await send(s, 'draw')
  await idle(s)
  const vpc = byId('vpc')!, out = byId('out')!, inside = byId('in')!
  expect(out.x + out.w).toBeLessThanOrEqual(vpc.x)
  expect(vpc.x + vpc.w).toBeGreaterThan(inside.x + inside.w)
  expect(inside.frameId).toBe('vpc')
  expect(out.frameId).toBeFalsy()
})

test('table columns are ports by name, and junk fields never reach the document', async () => {
  const s = session(mock({ calls: [['add_elements', { elements: [
    { id: 'users', type: 'table', name: 'users', columns: [{ name: 'id', type: 'uuid', pk: true }], evil: 1 },
    { id: 'orders', type: 'table', name: 'orders', columns: [{ name: 'user_id', dataType: 'uuid', fk: true }] },
    { type: 'arrow', from: 'orders', to: 'users', fromPort: 'user_id', toPort: 'id', endHead: 'one' },
  ] }]] }))
  setMode(s, 'auto')
  await send(s, 'draw')
  await idle(s)
  expect(byId('users')).not.toHaveProperty('evil')
  expect(byId('users')).toMatchObject({ columns: [{ id: 'id', dataType: 'uuid' }] })
  expect((elements().find((e) => e.type === 'arrow') as LineElement).start!.portId).toBe('user_id')
})

test('invalid calls go back to the model without asking the user', async () => {
  const model = mock({ calls: [['add_elements', { elements: [{ catalog: 'data.oracle' }] }]] }, { text: 'Sorry.' })
  const s = session(model)
  await send(s, 'draw')
  await idle(s)
  expect(pendingIds(s)).toEqual([])
  expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain('unknown catalog id')
  // And the history that now holds the bad call can still be sent.
  await send(s, 'again')
  await idle(s)
  expect(s.chat.error).toBeUndefined()
})

test('free space is the nearest, and a frame around something is not on top of it', () => {
  const box = (x: number, y: number, w = 100, h = 50) => ({ box: { x, y, w, h }, frame: false })
  expect(freeOffset([box(500, 0)], [box(0, 0)])).toEqual([0, 0])
  expect(freeOffset([box(0, 0)], [box(0, 0)])).toEqual([0, 80])
  expect(freeOffset([{ box: { x: -50, y: -50, w: 300, h: 200 }, frame: true }], [box(0, 0)])).toEqual([0, 0])
  expect(freeOffset([box(20, 20)], [{ box: { x: 0, y: 0, w: 400, h: 300 }, frame: true }])).toEqual([0, 0])
})

// ---- context and history ----

test('context is a summary, with details only for what was attached and still exists', () => {
  const [a, b] = addElements([{ type: 'node', text: 'API' }, { type: 'node', text: 'Secret plan', subtitle: 'details' }])
  setSelection([a])
  const summary = canvasContext()
  expect(summary).toContain('elements: 2 (2 node)')
  expect(summary).toContain(`${a} node "API"`)
  expect(summary).not.toContain('details')
  const attached = canvasContext([b, 'gone'])
  expect(attached).toContain('details')
  expect(attached).not.toContain('gone')
})

test('an interrupted tool call gets a result before the next request', () => {
  const messages = [{ id: 'a', role: 'assistant', parts: [
    { type: 'tool-add_elements', toolCallId: '1', state: 'approval-requested', input: {}, approval: { id: 'x' } },
    { type: 'tool-connect', toolCallId: '2', state: 'input-streaming' },
    { type: 'text', text: 'hi' },
  ] }] as unknown as ChatMessage[]
  expect(settle(messages)[0].parts).toEqual([
    expect.objectContaining({ toolCallId: '1', state: 'output-error' }),
    { type: 'text', text: 'hi' },
  ])
})

// ---- caching ----

test('each turn only appends to what was sent before', async () => {
  const model = mock({ calls: [diagram] }, { text: 'Drawn.' }, { text: 'Fine.' })
  const s = session(model)
  setMode(s, 'auto')
  await send(s, 'draw')
  await idle(s)
  // A changed canvas must only change the newest message.
  updateElements({ api: { text: 'Gateway' } })
  setSelection(['db'])
  await send(s, 'review')
  await idle(s)
  const prompts = model.doStreamCalls.map((c) => c.prompt)
  const bare = (p: unknown) => JSON.parse(JSON.stringify(p, (k, v) => (k === 'providerOptions' ? undefined : v))) as unknown[]
  for (let i = 1; i < prompts.length; i++) expect(bare(prompts[i]).slice(0, prompts[i - 1].length)).toEqual(bare(prompts[i - 1]))
  expect(prompts.map((p) => p[0])).toEqual(prompts.map(() => prompts[0][0]))
  expect(model.doStreamCalls.map((c) => JSON.stringify(c.tools))).toEqual(prompts.map(() => JSON.stringify(model.doStreamCalls[0].tools)))
  expect(s.state.getState().usage).toEqual({ input: 300, output: 30, cached: 180, context: 110 })
  expect(SYSTEM_PROMPT).not.toContain(new Date().getFullYear().toString() + '-')
})

test('Claude gets two cache breakpoints, others none, OpenAI a stable key', async () => {
  expect(cachingFor({ type: 'anthropic' }, 'claude', 'k')).toEqual({ markers: true, promptCacheKey: undefined })
  expect(cachingFor({ type: 'anthropic-compatible' }, 'x', 'k').markers).toBe(true)
  expect(cachingFor({ type: 'openrouter' }, 'anthropic/claude', 'k').markers).toBe(true)
  expect(cachingFor({ type: 'openrouter' }, 'openai/gpt', 'k').markers).toBe(false)
  expect(cachingFor({ type: 'openai' }, 'gpt', 'k')).toEqual({ markers: false, promptCacheKey: 'k' })
  expect(cachingFor({ type: 'google' }, 'gemini', 'k')).toEqual({ markers: false, promptCacheKey: undefined })
  expect(cachingFor({ type: 'openai-compatible' }, 'deepseek', 'k').markers).toBe(false)

  const twice = markLast(markLast([{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }]).concat({ role: 'user', content: 'c' }))
  expect(twice.map((m) => !!m.providerOptions?.anthropic?.cacheControl)).toEqual([false, false, true])

  useAi.setState({ connectors: [{ ...connector, type: 'anthropic' }] })
  const model = mock({ calls: [['describe_document', {}]] }, { text: 'ok' })
  const s = session(model)
  await send(s, 'hi')
  await idle(s)
  for (const call of model.doStreamCalls) {
    const marked = call.prompt.map((m) => !!m.providerOptions?.anthropic?.cacheControl)
    expect(marked[0]).toBe(true)
    expect(marked.at(-1)).toBe(true)
    expect(marked.filter(Boolean)).toHaveLength(2)
  }
})

// ---- keys ----

test('the key never reaches the chat record or an error text', async () => {
  const s = session(mock({ calls: [['describe_document', {}]] }, { error: Object.assign(new Error(`bad request for ${KEY}`), { statusCode: 400 }) }))
  await send(s, 'hi')
  await vi.waitFor(() => expect(s.chat.status).toBe('error'))
  expect(s.chat.error!.message).toContain('[key]')
  expect(s.chat.error!.message).not.toContain(KEY)
  await save(s)
  const stored = JSON.stringify(db.get(chatRecordKey(s.docId)))
  expect(stored).toContain('describe_document')
  expect(stored).not.toContain(KEY)
  expect(JSON.stringify(useStore.getState().doc)).not.toContain(KEY)
})

test('failures are said in plain words', () => {
  const c = connector
  expect(explain({ statusCode: 401, message: 'no' }, c)).toMatch(/key was rejected/)
  expect(explain({ statusCode: 402, message: 'Insufficient Balance' }, c)).toMatch(/No credit/)
  expect(explain({ statusCode: 429, message: 'slow down' }, c)).toMatch(/Rate limit/)
  expect(explain({ statusCode: 400, message: "This model's maximum context length is 1" }, c)).toMatch(/too long/)
  expect(explain({ statusCode: 400, message: 'registry.ollama.ai/x does not support tools' }, c)).toMatch(/cannot use tools/)
  expect(explain(new TypeError('Failed to fetch'), c)).toMatch(/CORS/)
  expect(explain(new TypeError('Failed to fetch'), { ...c, baseURL: 'http://localhost:11434/v1' })).toMatch(/OLLAMA_ORIGINS/)
})

test('every recipe has a name, a description and a body', () => {
  expect(recipes.map((r) => r.name)).toHaveLength(10)
  for (const r of recipes) expect(r.name && r.description && r.body).toBeTruthy()
})

test('a canvas keeps its earlier chats; they can be renamed, reopened, deleted and brought back', async () => {
  const s = session(mock({ text: 'One.' }, { text: 'Two.' }))
  await send(s, 'first question')
  await idle(s)
  const first = s.cacheKey
  expect(titleOf({ messages: s.chat.messages })).toBe('first question')

  openChat(s)
  expect(s.chat.messages).toEqual([])
  await send(s, 'second')
  await idle(s)
  setTitle(s, 'Renamed')

  openChat(s, first)
  expect(s.chat.messages).toHaveLength(2)
  expect(s.state.getState().past.map(titleOf)).toEqual(['Renamed'])

  const back = deleteChat(s, first)
  expect(s.chat.messages).toEqual([])
  expect(s.state.getState().past.map(titleOf)).toEqual(['Renamed'])
  back()
  await save(s)
  const stored = db.get(chatRecordKey(s.docId)) as ChatRecord
  expect(stored.past!.map(titleOf)).toEqual(['first question', 'Renamed'])
  expect(createSession(s.docId, stored).state.getState().past).toHaveLength(2)
})

test('the oldest turns are left out when a chat nears the context window, never the current one', () => {
  const say = (role: 'user' | 'assistant', chars: number) => ({ role, content: 'x'.repeat(chars) })
  // Three turns of about 2000 tokens each.
  const messages = [1, 2, 3].flatMap(() => [say('user', 4000), say('assistant', 4000)])
  expect(fit(messages, 256_000)).toBe(messages)
  expect(fit(messages, 13_000)).toEqual(messages.slice(2))
  expect(fit(messages, 8000)).toEqual(messages.slice(4))
})
