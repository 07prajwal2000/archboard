import { simulateReadableStream } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { beforeEach, expect, test, vi } from 'vitest'
import { emptyDoc, loadDoc, useStore } from '../core/store'
import { db } from '../io/idb.fake'
import { approvalFor } from './agent'
import { externalOf } from './describe'
import {
  authHeaders, drop, explainMcp, externalTools, MAX_RESULT, prefixes, resultText, scrubber, serverProblem, testServer, toolNames, type McpServer,
} from './mcp'
import { chatRecordKey, createSession, openChat, respond, save, send, setOff, useAi, type ChatRecord, type Session } from './session'

vi.mock('idb-keyval', () => import('../io/idb.fake'))

const TOKEN = 'mcp-SECRET-token-42'
const server = (id: string, name: string, url = `https://${id}.test/mcp`): McpServer => ({ id, name, url, auth: { type: 'bearer', token: TOKEN } })
const docs = server('s1', 'Price docs')
const broken = server('s2', 'Broken')

/** A tiny Streamable HTTP server. It echoes the credentials back, which must get no further. */
let sessions = 0
const called: string[] = []
let hung: AbortSignal | null | undefined
const fetched = vi.fn(async (input: string, init: RequestInit) => {
  // Like duckduckgo-mcp-server: a GET without a session is refused, yet hands out a session id that nothing accepts.
  if (input.includes('s3.test')) {
    if (init.method === 'GET') return new Response('no session', { status: 400, headers: { 'mcp-session-id': 'dead' } })
    if (new Headers(init.headers).get('mcp-session-id') === 'dead') return new Response('unknown session', { status: 404 })
    const { id, method } = JSON.parse(String(init.body)) as { id?: number; method: string }
    if (id === undefined) return new Response('', { status: 202 })
    const result = method === 'initialize'
      ? { protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'duck', version: '1' } }
      : { tools: [{ name: 'search', inputSchema: { type: 'object' } }] }
    return Response.json({ jsonrpc: '2.0', id, result })
  }
  if (input.includes('s2.test')) return new Response('no', { status: 401 })
  if (init.method !== 'POST') return new Response('', { status: 405 })
  const { id, method, params } = JSON.parse(String(init.body)) as { id?: number; method: string; params?: { name: string; arguments?: { q?: string } } }
  if (id === undefined) return new Response('', { status: 202 })
  const session = new Headers(init.headers).get('mcp-session-id')
  if (method !== 'initialize' && session !== `session-${sessions}`) return new Response('unknown session', { status: 404 })
  const reply = (result: unknown) => Response.json({ jsonrpc: '2.0', id, result }, { headers: method === 'initialize' ? { 'mcp-session-id': `session-${++sessions}` } : {} })
  if (method === 'initialize') return reply({ protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } })
  if (method === 'tools/list') {
    return reply({ tools: [
      { name: 'update page', inputSchema: { type: 'object' } },
      { name: 'search', description: `Uses ${TOKEN}`, inputSchema: { type: 'object', properties: { q: { type: 'string' } } }, annotations: { readOnlyHint: true } },
    ] })
  }
  called.push(params!.name)
  // Never answers: only an abort ends it.
  if (params!.arguments?.q === 'hang') {
    hung = init.signal
    return new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))
  }
  if (params!.name === 'update page') return reply({ isError: true, content: [{ type: 'text', text: `denied for ${init.headers && new Headers(init.headers).get('authorization')}` }] })
  return reply({ content: [{ type: 'text', text: `found it with ${TOKEN}` }, { type: 'image', data: 'QUJD', mimeType: 'image/png' }] })
})
vi.stubGlobal('fetch', fetched)

beforeEach(() => {
  loadDoc(emptyDoc())
  db.clear()
  db.set(`doc:${useStore.getState().doc.id}`, {})
  drop(docs.id)
  called.length = 0
  fetched.mockClear()
  useAi.setState({
    connectors: [{ id: 'c', name: 'Mock', type: 'openai-compatible', apiKey: 'k', baseURL: 'https://model.test', models: ['m'] }],
    picked: { connectorId: 'c', model: 'm' },
    servers: [docs, broken],
  })
})

type Reply = { text: string } | { calls: [string, unknown][] }
let callId = 0
const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }
const mock = (...script: Reply[]) => new MockLanguageModelV4({
  doStream: async () => {
    const reply = script.shift() ?? { text: 'Done.' }
    const chunks = 'text' in reply
      ? [{ type: 'text-start', id: 't' }, { type: 'text-delta', id: 't', delta: reply.text }, { type: 'text-end', id: 't' }]
      : reply.calls.map(([toolName, input]) => ({ type: 'tool-call', toolCallId: `mcp${++callId}`, toolName, input: JSON.stringify(input) }))
    const finishReason = { unified: 'text' in reply ? 'stop' : 'tool-calls', raw: undefined }
    return { stream: simulateReadableStream({ chunks: [...chunks, { type: 'finish', finishReason, usage }] as never[], chunkDelayInMs: null }) }
  },
})
const session = (model: MockLanguageModelV4) => createSession(useStore.getState().doc.id, undefined, () => model)
const idle = (s: Session) => vi.waitFor(() => expect(s.chat.status).toBe('ready'))
type Part = { state?: string; approval?: { id: string }; toolMetadata?: unknown; errorText?: string; output?: unknown }
const parts = (s: Session) => s.chat.messages.flatMap((m) => m.parts) as Part[]
const pendingIds = (s: Session) => parts(s).flatMap((p) => (p.state === 'approval-requested' ? [p.approval!.id] : []))
const toolsSent = (model: MockLanguageModelV4, i = 0) => model.doStreamCalls[i].tools!.map((t) => t.name)

test('auth headers carry any text', () => {
  expect(authHeaders({ type: 'none' })).toEqual({})
  expect(authHeaders({ type: 'bearer', token: 't' })).toEqual({ authorization: 'Bearer t' })
  const basic = authHeaders({ type: 'basic', user: 'zoë', password: 'pässword€' }).authorization
  expect(Buffer.from(basic.slice(6), 'base64').toString('utf8')).toBe('zoë:pässword€')
  expect(authHeaders({ type: 'headers', headers: [{ name: 'x-key', value: 'v' }, { name: '', value: 'ignored' }] })).toEqual({ 'x-key': 'v' })
})

test('only https, or http on this machine, with no credentials in the address', () => {
  const problem = (url: string) => serverProblem({ url, auth: { type: 'none' } })
  expect(problem('https://mcp.exa.ai/mcp')).toBe('')
  expect(problem('http://localhost:3000/mcp')).toBe('')
  expect(problem('http://example.com/mcp')).toMatch(/https/)
  expect(problem('http://localhost.example.com/mcp')).toMatch(/https/)
  expect(problem('https://user:pw@example.com/mcp')).toMatch(/Basic/)
  expect(problem('nonsense')).toMatch(/URL/)
  expect(serverProblem({ url: 'https://a.test', auth: { type: 'headers', headers: [{ name: 'bad name', value: 'v' }] } })).toMatch(/header/)
  expect(scrubber({ url: 'https://a.test/mcp?key=abcd1234', auth: { type: 'none' } })('got abcd1234')).toBe('got [hidden]')
})

test('tool names are safe, unique, stable and never a built-in one', () => {
  const byId = prefixes([server('a', 'Exa'), server('b', 'exa'), server('c', 'My Docs! (v2)'), server('d', '检索'), server('e', '21st')])
  expect([...byId.values()]).toEqual(['Exa', 'exa_2', 'My_Docs_v2', 'mcp', 's_21st'])
  const long = 'x'.repeat(80)
  const names = toolNames('add', ['elements', 'a b', 'a_b', `${long}1`, `${long}2`])
  expect(names.slice(0, 3)).toEqual(['add__elements', 'add__a_b', 'add__a_b_2'])
  expect(new Set(names).size).toBe(5)
  for (const name of names) expect(name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/)
})

test('results are cut when long, without binary content, and errors throw', () => {
  const long = resultText({ content: [{ type: 'text', text: 'a'.repeat(MAX_RESULT + 5) }] })
  expect(long).toContain('[Cut: 5 more characters')
  expect(long.length).toBeLessThan(MAX_RESULT + 80)
  expect(resultText({ content: [{ type: 'image', data: 'QUJD', mimeType: 'image/png' }, { type: 'resource', resource: { blob: 'QUJD', mimeType: 'application/pdf' } }] }))
    .toBe('[image/png content left out]\n[application/pdf content left out]')
  expect(resultText({ content: [], structuredContent: { a: 1 } })).toBe('{"a":1}')
  expect(() => resultText({ isError: true, content: [{ type: 'text', text: 'nope' }] })).toThrow('nope')
})

test('read-only external tools run freely, the others ask, and Auto runs all', () => {
  expect(approvalFor('x__y', 'ask', { readOnly: true })).toBeUndefined()
  expect(approvalFor('x__y', 'ask', { readOnly: false })).toBe('user-approval')
  expect(approvalFor('x__y', 'auto', { readOnly: false })).toBeUndefined()
})

test('a failing server is reported and the others still work', async () => {
  const external = await externalTools([docs, broken], new Set())
  expect(Object.keys(external.tools)).toEqual(['Price_docs__search', 'Price_docs__update_page'])
  expect(external.failed).toEqual([{ name: 'Broken', why: expect.stringContaining('401') }])
  expect(external.tokens).toBeGreaterThan(0)
  for (const [, init] of fetched.mock.calls) expect(init).toMatchObject({ redirect: 'error', referrerPolicy: 'no-referrer' })
})

test('results and errors reach the model and the chat without the credentials, and an expired session is renewed', async () => {
  const model = mock({ calls: [['Price_docs__search', { q: 'a' }]] }, { calls: [['Price_docs__update_page', {}]] })
  const s = session(model)
  await send(s, 'look up')
  await vi.waitFor(() => expect(pendingIds(s)).toHaveLength(1))
  await idle(s)
  // The read-only one ran by itself; the other waits.
  expect(called).toEqual(['search'])
  expect(s.state.getState().failed.map((f) => f.name)).toEqual(['Broken'])
  sessions++ // The server forgets the session.
  await respond(s, pendingIds(s), true)
  await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(3))
  await idle(s)
  expect(called).toEqual(['search', 'update page'])
  expect(parts(s).find((p) => p.state === 'output-error')!.errorText).toContain('denied for [hidden]')
  expect(externalOf(parts(s).find((p) => p.state === 'output-error')!)).toEqual({ server: 'Price docs', tool: 'update page' })
  await save(s)
  const seen = JSON.stringify([model.doStreamCalls.map((c) => [c.prompt, c.tools]), db.get(chatRecordKey(s.docId))])
  expect(seen).toContain('found it with [hidden]')
  expect(seen).toContain('[image/png content left out]')
  expect(seen).not.toContain(TOKEN)
  expect(seen).not.toContain('QUJD')
})

test('what is switched off stays with its chat, and old calls to it still send', async () => {
  const model = mock({ calls: [['Price_docs__search', {}]] })
  const s = session(model)
  await send(s, 'one')
  await idle(s)
  expect(toolsSent(model)).toContain('Price_docs__search')

  setOff(s, `${docs.id}/search`, true)
  setOff(s, broken.id, true)
  fetched.mockClear()
  await send(s, 'two')
  await idle(s)
  expect(toolsSent(model, 2)).not.toContain('Price_docs__search')
  expect(toolsSent(model, 2)).toContain('Price_docs__update_page')
  expect(fetched.mock.calls.filter(([url]) => url.includes('s2.test'))).toEqual([])
  expect(s.chat.error).toBeUndefined()

  // A deleted server leaves its calls in the history.
  useAi.setState({ servers: [] })
  await send(s, 'three')
  await idle(s)
  expect(s.chat.error).toBeUndefined()

  await save(s)
  const stored = db.get(chatRecordKey(s.docId)) as ChatRecord
  expect(stored.off).toEqual([`${docs.id}/search`, broken.id])
  expect(createSession(s.docId, stored).state.getState().off).toEqual(stored.off)
  openChat(s)
  expect(s.state.getState().off).toEqual([])
  openChat(s, stored.cacheKey)
  expect(s.state.getState().off).toEqual(stored.off)
  // A record from before the field.
  const { off: _, ...old } = stored
  expect(createSession(s.docId, old).state.getState().off).toEqual([])
})

test('approving a call whose tool has been switched off gets an answer, not a broken history', async () => {
  const model = mock({ calls: [['Price_docs__update_page', {}]] })
  const s = session(model)
  await send(s, 'change it')
  await vi.waitFor(() => expect(pendingIds(s)).toHaveLength(1))
  await idle(s)
  setOff(s, docs.id, true)
  await respond(s, pendingIds(s), true)
  await vi.waitFor(() => expect(model.doStreamCalls).toHaveLength(2))
  await idle(s)
  expect(called).toEqual([])
  expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain('switched off')
  expect(s.chat.error).toBeUndefined()
})

test('Stop cancels a running call', async () => {
  const s = session(mock({ calls: [['Price_docs__search', { q: 'hang' }]] }))
  void send(s, 'wait')
  await vi.waitFor(() => expect(hung?.aborted).toBe(false))
  await s.chat.stop()
  await vi.waitFor(() => expect(hung!.aborted).toBe(true))
  await idle(s)
  expect(s.chat.error).toBeUndefined()
})

test('failures are told apart', () => {
  const say = (error: object) => explainMcp(error, docs)
  expect(say({ statusCode: 401 })).toMatch(/refused the credentials/)
  expect(say({ statusCode: 403 })).toMatch(/denied access/)
  expect(say(new TypeError('Failed to fetch'))).toMatch(/CORS/)
  expect(say({ statusCode: 404, message: 'POSTing to endpoint' })).toMatch(/does not answer like an MCP server/)
  expect(say({ statusCode: 200, message: 'Unexpected content type: text/html' })).toMatch(/does not answer like an MCP server/)
  expect(say({ code: -32602, message: `bad argument near ${TOKEN}` })).toBe('bad argument near [hidden]')
})

test('no GET is sent, so a refused one cannot leave a dead session behind', async () => {
  await expect(testServer(server('s3', 'Duck'))).resolves.toEqual(['search'])
  expect(fetched.mock.calls.filter(([, init]) => init.method === 'GET')).toEqual([])
})
