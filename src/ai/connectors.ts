/** Provider connections and their keys, in their own IndexedDB database: no canvas, export or chat ever holds a key. */
import { createStore, get, set } from 'idb-keyval'

export type ProviderType = 'anthropic' | 'openai' | 'google' | 'openrouter' | 'openai-compatible' | 'anthropic-compatible'
export interface Connector {
  id: string
  name: string
  type: ProviderType
  apiKey: string
  /** Only for the compatible types. */
  baseURL: string
  models: string[]
  /** In tokens; DEFAULT_CONTEXT when not set. */
  contextWindow?: number
}
export const DEFAULT_CONTEXT = 256_000

export const PROVIDERS: Record<ProviderType, { label: string; host: string }> = {
  anthropic: { label: 'Claude', host: 'https://api.anthropic.com/v1' },
  openai: { label: 'OpenAI', host: 'https://api.openai.com/v1' },
  google: { label: 'Gemini', host: 'https://generativelanguage.googleapis.com/v1beta' },
  openrouter: { label: 'OpenRouter', host: 'https://openrouter.ai/api/v1' },
  'openai-compatible': { label: 'OpenAI-compatible', host: '' },
  'anthropic-compatible': { label: 'Claude-compatible', host: '' },
}

/** OpenAI-compatible services that only differ in their address. */
export const PRESETS = [
  { name: 'DeepSeek', baseURL: 'https://api.deepseek.com' },
  { name: 'Groq', baseURL: 'https://api.groq.com/openai/v1' },
  { name: 'Ollama', baseURL: 'http://localhost:11434/v1' },
  { name: 'LM Studio', baseURL: 'http://localhost:1234/v1' },
]

export const isCompatible = (type: ProviderType) => type.endsWith('-compatible')
export const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url)
export const baseOf = (c: Pick<Connector, 'type' | 'baseURL'>) => (isCompatible(c.type) ? c.baseURL.replace(/\/+$/, '') : PROVIDERS[c.type].host)

export const db = createStore('archboard-ai', 'kv')
export const loadConnectors = async () => (await get<Connector[]>('connectors', db)) ?? []
export const saveConnectors = (list: Connector[]) => set('connectors', list, db)

/** The provider sees where the request comes from (CORS needs that), but not the page address. */
export const quietFetch: typeof fetch = (input, init) => fetch(input, { ...init, referrerPolicy: 'no-referrer' })

export const claudeHeaders = { 'anthropic-dangerous-direct-browser-access': 'true' }

export async function listModels(c: Connector): Promise<string[]> {
  const claude = c.type.startsWith('anthropic')
  const headers: Record<string, string> =
    claude ? { 'x-api-key': c.apiKey, 'anthropic-version': '2023-06-01', ...claudeHeaders }
    : c.type === 'google' ? { 'x-goog-api-key': c.apiKey }
    : c.apiKey ? { authorization: `Bearer ${c.apiKey}` } : {}
  const query = claude ? '?limit=1000' : c.type === 'google' ? '?pageSize=1000' : ''
  const res = await quietFetch(`${baseOf(c)}/models${query}`, { headers })
  if (!res.ok) throw Object.assign(new Error(await res.text()), { statusCode: res.status })
  const body = (await res.json()) as { data?: { id: string }[]; models?: { name: string; supportedGenerationMethods?: string[] }[] }
  const ids = body.data?.map((m) => m.id)
    ?? body.models?.filter((m) => m.supportedGenerationMethods?.includes('generateContent') ?? true).map((m) => m.name.replace(/^models\//, ''))
  return (ids ?? []).filter((id) => typeof id === 'string').sort()
}
