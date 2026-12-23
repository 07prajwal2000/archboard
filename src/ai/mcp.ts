/**
 * Remote MCP servers: their settings, one connection each, and their tools as AI SDK tools.
 * Credentials stay in the request headers: every text that comes back is scrubbed of them.
 */
import { createMCPClient, type MCPClient } from '@ai-sdk/mcp'
import { dynamicTool, jsonSchema, type ToolSet } from 'ai'
import { get, set } from 'idb-keyval'
import { db, isLocal, quietFetch } from './connectors'

export type Auth =
  | { type: 'none' }
  | { type: 'bearer'; token: string }
  | { type: 'basic'; user: string; password: string }
  | { type: 'headers'; headers: { name: string; value: string }[] }
export interface McpServer { id: string; name: string; url: string; auth: Auth }

export const MCP_PRESETS = [
  { name: 'Exa', url: 'https://mcp.exa.ai/mcp' },
  { name: 'Jina', url: 'https://mcp.jina.ai/v1' },
  { name: 'Firecrawl', url: 'https://mcp.firecrawl.dev/v2/mcp' },
  { name: 'Context7', url: 'https://mcp.context7.com/mcp' },
  { name: 'Microsoft Learn', url: 'https://learn.microsoft.com/api/mcp' },
]

export const loadServers = async () => (await get<McpServer[]>('mcp', db)) ?? []
export const storeServers = (list: McpServer[]) => set('mcp', list, db)

// ---- addresses, headers and secrets ----

export function authHeaders(auth: Auth): Record<string, string> {
  if (auth.type === 'bearer') return { authorization: `Bearer ${auth.token}` }
  if (auth.type === 'basic') {
    // btoa takes bytes only, so the text goes in as UTF-8.
    const bytes = new TextEncoder().encode(`${auth.user}:${auth.password}`)
    return { authorization: `Basic ${btoa(String.fromCharCode(...bytes))}` }
  }
  if (auth.type === 'headers') return Object.fromEntries(auth.headers.filter((h) => h.name).map((h) => [h.name, h.value]))
  return {}
}

/** Why it cannot be saved or contacted, or ''. */
export function serverProblem(server: Pick<McpServer, 'url' | 'auth'>): string {
  let url: URL
  try {
    url = new URL(server.url)
  } catch {
    return 'Enter the server URL, starting with https://.'
  }
  if (url.username || url.password) return 'Take the user name and password out of the URL and use Basic authentication.'
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal(url.href))) return 'The URL must use https. Only localhost can be reached over http.'
  const { auth } = server
  if (auth.type === 'bearer' && !auth.token) return 'Enter the token.'
  if (auth.type === 'basic' && !auth.user && !auth.password) return 'Enter the user name and password.'
  if (auth.type === 'basic' && auth.user.includes(':')) return 'A user name for Basic authentication cannot contain a colon.'
  try {
    new Headers(authHeaders(auth))
  } catch {
    return 'A header name or value has characters that HTTP does not allow.'
  }
  return ''
}

/** Replaces anything secret about this server, in case the server sends it back. */
export function scrubber(server: Pick<McpServer, 'url' | 'auth'>): (text: string) => string {
  const { auth } = server
  const secrets = Object.values(authHeaders(auth)).flatMap((v) => [v, v.replace(/^(Bearer|Basic) /, '')])
  if (auth.type === 'bearer') secrets.push(auth.token)
  if (auth.type === 'basic') secrets.push(auth.password)
  // Some services take the key in the address.
  if (URL.canParse(server.url)) secrets.push(...new URL(server.url).searchParams.values())
  const list = [...new Set(secrets)].filter((s) => s.length > 3 && s !== 'true' && s !== 'false').sort((a, b) => b.length - a.length)
  return (text) => list.reduce((t, s) => t.replaceAll(s, '[hidden]'), text)
}

// ---- connections ----

export const CONNECT_MS = 10_000
export const CALL_MS = 60_000

/** No referrer and no redirects, which would carry the credentials somewhere else. */
export const mcpFetch: typeof fetch = (input, init) => {
  // A GET only asks for server-initiated messages, which Archboard does not use. The SDK sends one before it has a
  // session: a server that refuses it but names a session id leaves the SDK holding a dead one, and the next POST
  // gets 404. A 405 is how a server says it offers no such stream, and the SDK leaves it at that.
  if (init?.method === 'GET') return Promise.resolve(new Response(null, { status: 405 }))
  const headers = new Headers(init?.headers)
  // The SDK sets one; where a browser sends it, the server's CORS rules would have to allow it.
  headers.delete('user-agent')
  return quietFetch(input, { ...init, headers, redirect: 'error' })
}

type Listed = Awaited<ReturnType<MCPClient['listTools']>>['tools'][number]
interface Connection { client: MCPClient; tools: Listed[] }

type Failure = { name?: string; message?: string; statusCode?: number; code?: unknown; responseBody?: string }

export function explainMcp(error: unknown, server: McpServer): string {
  const e = (error ?? {}) as Failure
  const status = e.statusCode
  const message = String(e.message ?? error)
  // A numeric code is a JSON-RPC error, so a "timed out" in it is the server's own matter.
  if (e.name === 'TimeoutError' || (typeof e.code !== 'number' && /timed out/i.test(message))) return 'It did not answer in time.'
  if (status === 401) return 'It refused the credentials (HTTP 401). Check the authentication settings.'
  if (status === 403) return 'It denied access (HTTP 403). The credentials may lack permission.'
  if (status === 429) return 'Rate limit reached (HTTP 429). Wait a moment.'
  if (status !== undefined && status >= 500) return `The server failed (HTTP ${status}).`
  if (status === undefined && /failed to fetch|cannot connect|networkerror|load failed|fetch failed/i.test(message)) {
    if (globalThis.navigator?.onLine === false) return 'You are offline.'
    return 'Could not reach it. The address may be wrong, the server may be down, or it may refuse requests from browsers on this site (CORS).'
  }
  if (/does not support tools/i.test(message)) return 'It offers no tools.'
  // A JSON-RPC error is the server's own answer.
  if (typeof e.code === 'number') return scrubber(server)(message).slice(0, 600)
  return `This address does not answer like an MCP server over Streamable HTTP${status ? ` (HTTP ${status})` : ''}.`
}

async function open(server: McpServer): Promise<Connection> {
  const problem = serverProblem(server)
  if (problem) throw new Error(problem)
  const signal = AbortSignal.timeout(CONNECT_MS)
  let client: MCPClient | undefined
  try {
    client = await createMCPClient({
      transport: { type: 'http', url: server.url, headers: authHeaders(server.auth), redirect: 'error', fetch: mcpFetch },
      // Discovery adds request headers that many servers' CORS rules refuse.
      protocolVersionDiscovery: false,
      clientName: 'archboard',
      initializationOptions: { signal },
      // The default would log, and there is nothing to add to the error a request gets.
      onUncaughtError: () => {},
    })
    const tools: Listed[] = []
    let cursor: string | undefined
    for (let page = 0; page < 20; page++) {
      const result = await client.listTools({ params: cursor ? { cursor } : undefined, options: { signal } })
      tools.push(...result.tools)
      cursor = result.nextCursor
      if (!cursor) break
    }
    const scrub = scrubber(server)
    return {
      client,
      // Sorted: the same order on every request, however the server lists them.
      tools: tools.sort((a, b) => (a.name < b.name ? -1 : 1)).map((t) => ({
        ...t,
        description: t.description && scrub(t.description),
        inputSchema: JSON.parse(scrub(JSON.stringify(t.inputSchema))) as Listed['inputSchema'],
      })),
    }
  } catch (error) {
    void client?.close().catch(() => {})
    throw new Error(explainMcp(signal.aborted ? signal.reason : error, server))
  }
}

const pool = new Map<string, { key: string; connection: Promise<Connection> }>()
const keyOf = (s: McpServer) => JSON.stringify([s.url, s.auth])

export function drop(id: string) {
  const entry = pool.get(id)
  pool.delete(id)
  void entry?.connection.then((c) => c.client.close()).catch(() => {})
}

export function connect(server: McpServer): Promise<Connection> {
  const have = pool.get(server.id)
  if (have?.key === keyOf(server)) return have.connection
  drop(server.id)
  const entry = { key: keyOf(server), connection: open(server) }
  pool.set(server.id, entry)
  // A failure is not remembered: the next request tries again.
  entry.connection.catch(() => {
    if (pool.get(server.id) === entry) pool.delete(server.id)
  })
  return entry.connection
}

/** Closes the connections of servers that were deleted or changed. */
export function dropStale(list: McpServer[]) {
  for (const [id, entry] of pool) {
    const server = list.find((s) => s.id === id)
    if (!server || keyOf(server) !== entry.key) drop(id)
  }
}

/** Connects apart from the pool and returns the tool names. */
export async function testServer(server: McpServer): Promise<string[]> {
  const { client, tools } = await open(server)
  void client.close().catch(() => {})
  return tools.map((t) => t.name)
}

/** Lets Stop end a wait without ending the shared connection attempt. */
function unlessAborted<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    if (signal.aborted) return abort()
    signal.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

// ---- results ----

export const MAX_RESULT = 30_000

type Content = { type: string; text?: string; mimeType?: string; name?: string; uri?: string; resource?: { text?: string; mimeType?: string } }

/** A call result as text for the model and the chat record: cut when long, binary content left out. Throws for `isError`. */
export function resultText(result: unknown, scrub: (text: string) => string = (t) => t): string {
  const r = result as { content?: Content[]; structuredContent?: unknown; toolResult?: unknown; isError?: boolean }
  const parts = (r.content ?? []).map((c) => {
    if (c.type === 'text') return c.text ?? ''
    if (c.type === 'resource' && c.resource?.text !== undefined) return c.resource.text
    if (c.type === 'resource_link') return `${c.name ?? 'Resource'}: ${c.uri}`
    return `[${c.mimeType ?? c.resource?.mimeType ?? c.type} content left out]`
  })
  const other = r.structuredContent ?? r.toolResult
  let text = scrub(parts.join('\n') || (other === undefined ? '' : JSON.stringify(other)))
  if (text.length > MAX_RESULT) text = `${text.slice(0, MAX_RESULT)}\n[Cut: ${text.length - MAX_RESULT} more characters are not shown.]`
  if (r.isError) throw new Error(text || 'The tool reported an error.')
  return text
}

/** The server no longer knows the session, so the call did not run. */
const sessionGone = (e: Failure) => e.statusCode === 404 || (e.statusCode === 400 && /session/i.test(`${e.message} ${e.responseBody}`))

async function call(server: McpServer, name: string, args: Record<string, unknown>, stop?: AbortSignal): Promise<string> {
  const scrub = scrubber(server)
  for (let again = false; ; again = true) {
    const { client } = await unlessAborted(connect(server), stop)
    const timeout = AbortSignal.timeout(CALL_MS)
    let result: unknown
    try {
      result = await client.callTool({ name, arguments: args, options: { signal: stop ? AbortSignal.any([stop, timeout]) : timeout } })
    } catch (error) {
      if (stop?.aborted) throw error
      const e = error as Failure
      if (!timeout.aborted && !again && sessionGone(e)) {
        drop(server.id)
        continue
      }
      // Anything but the server's own error leaves the connection in doubt.
      if (typeof e.code !== 'number' || sessionGone(e)) drop(server.id)
      throw new Error(explainMcp(timeout.aborted ? timeout.reason : error, server))
    }
    return resultText(result, scrub)
  }
}

// ---- tools ----

const slug = (text: string, max: number) => text.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/_{2,}/g, '_').replace(/^_+/, '').slice(0, max).replace(/_+$/, '')

const unique = (base: string, used: Set<string>) => {
  let name = base
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 64 - `_${n}`.length)}_${n}`
  used.add(name.toLowerCase())
  return name
}

/** One per server, by list order, whether or not it can be reached: names must not move between requests. */
export function prefixes(servers: McpServer[]): Map<string, string> {
  const used = new Set<string>()
  return new Map(servers.map((s) => {
    const base = slug(s.name, 24) || 'mcp'
    // Gemini wants a letter first.
    return [s.id, unique(/^[a-zA-Z]/.test(base) ? base : `s_${base}`.slice(0, 24), used)]
  }))
}

/** `server__tool`. No built-in tool has `__`, so none can be shadowed. */
export function toolNames(prefix: string, tools: string[]): string[] {
  const used = new Set<string>()
  return tools.map((t) => unique(`${prefix}__${slug(t, 64) || 'tool'}`.slice(0, 64), used))
}

export interface ExternalTool {
  serverId: string
  server: string
  /** As the server calls it. */
  tool: string
  readOnly: boolean
}
export interface Unavailable { name: string; why: string }
export interface External {
  tools: ToolSet
  info: Map<string, ExternalTool>
  failed: Unavailable[]
  /** What the schemas add to every request, roughly, in tokens. */
  tokens: number
}

/** The tools of every server that is on. `off` holds server ids and `serverId/tool`. A server that fails is only reported. */
export async function externalTools(servers: McpServer[], off: ReadonlySet<string>, stop?: AbortSignal): Promise<External> {
  const out: External = { tools: {}, info: new Map(), failed: [], tokens: 0 }
  const names = prefixes(servers)
  const on = servers.filter((s) => !off.has(s.id))
  const connections = await unlessAborted(Promise.allSettled(on.map(connect)), stop)
  connections.forEach((connection, i) => {
    const server = on[i]
    if (connection.status === 'rejected') {
      out.failed.push({ name: server.name, why: (connection.reason as Error).message })
      return
    }
    const listed = connection.value.tools
    toolNames(names.get(server.id)!, listed.map((t) => t.name)).forEach((name, n) => {
      const t = listed[n]
      if (off.has(`${server.id}/${t.name}`)) return
      const info = { serverId: server.id, server: server.name, tool: t.name, readOnly: t.annotations?.readOnlyHint === true }
      const schema = { ...t.inputSchema, type: 'object', properties: t.inputSchema.properties ?? {} }
      out.info.set(name, info)
      out.tokens += Math.ceil(JSON.stringify([name, t.description, schema]).length / 4)
      out.tools[name] = dynamicTool({
        description: t.description,
        inputSchema: jsonSchema(schema as Parameters<typeof jsonSchema>[0]),
        // Stays on the chat's tool calls, so they can still be named once the server is gone.
        metadata: info as unknown as Parameters<typeof dynamicTool>[0]['metadata'],
        execute: (input, { abortSignal }) => call(server, t.name, input as Record<string, unknown>, abortSignal),
      })
    })
  })
  return out
}
