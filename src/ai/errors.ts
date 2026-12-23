/** Provider failures in plain words. The key is cut out of anything that is passed through. */
import { baseOf, isLocal, type Connector } from './connectors'

export function explain(error: unknown, c?: Connector): string {
  const outer = error as { lastError?: unknown } | undefined
  const e = (outer?.lastError ?? error) as { message?: string; statusCode?: number; responseBody?: string; cause?: unknown; error?: { message?: string } } | string
  const message = typeof e === 'string' ? e : e?.message ?? e?.error?.message ?? JSON.stringify(e)
  const status = typeof e === 'string' ? undefined : e?.statusCode
  const all = typeof e === 'string' ? e : `${message} ${e?.responseBody ?? ''} ${String(e?.cause ?? '')}`
  const redact = (text: string) => (c && c.apiKey.length > 3 ? text.replaceAll(c.apiKey, '[key]') : text)

  if (status === 402 || /insufficient[ _](quota|balance|funds|credit)|credit balance is too low/i.test(all))
    return 'No credit left on this account. Add credit at the provider, or switch connector.'
  if (status === 401 || /invalid[ _]?(x-)?api[ _-]?key|api key not valid|incorrect api key|authentication[ _](error|fails)/i.test(all))
    return 'The API key was rejected. Check it in AI settings.'
  if (status === 429) return 'Rate limit reached. Wait a moment and retry.'
  if (/context[ _]?(length|window)|maximum context|prompt is too long|too many (input )?tokens/i.test(all))
    return 'The conversation is too long for this model. Start a new chat, or lower the context window in AI settings.'
  if (/(does not|doesn't) support (tool|function)|(tool|function)[ _a-z]{0,12} (is |are )?(not supported|unsupported)|no endpoints found that support tool/i.test(all))
    return 'This model cannot use tools, which the canvas needs. Pick another model.'
  if (status === 403) return `The provider refused access. ${redact(message)}`
  if (status === 404) return `Not found: check the model id and the base URL. ${redact(message)}`
  if (status === undefined && /failed to fetch|cannot connect|networkerror|load failed/i.test(all)) {
    if (globalThis.navigator?.onLine === false) return 'You are offline. Retry when the network is back.'
    const url = c ? baseOf(c) : ''
    return isLocal(url)
      ? `Cannot reach ${url}. Is the server running, and does it allow this page? Ollama needs OLLAMA_ORIGINS=${globalThis.location?.origin ?? ''}`
      : 'Could not reach the provider. It may block requests from a browser (CORS), or the network is down.'
  }
  return redact(message).slice(0, 600)
}
