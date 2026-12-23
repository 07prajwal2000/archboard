import type { Doc } from '../core/types'
import { MAX_FILE_BYTES, parseFileBytes } from './format'

/**
 * Validates an https URL and converts github.com blob/raw links to raw.githubusercontent.com.
 * Query strings and hashes on converted GitHub URLs are dropped so raw files load cleanly.
 */
export function convertGithubUrl(raw: string): string {
  const trimmed = raw.trim()
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error(`Invalid URL: ${trimmed}`)
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Only https:// URLs are supported (got ${parsed.protocol})`)
  }

  if (parsed.hostname === 'github.com' || parsed.hostname === 'www.github.com') {
    const parts = parsed.pathname.split('/').filter(Boolean)
    // /<owner>/<repo>/blob/<ref>/<path...> or /<owner>/<repo>/raw/<ref>/<path...>
    if (parts.length >= 5 && (parts[2] === 'blob' || parts[2] === 'raw')) {
      const [owner, repo, , ...rest] = parts
      return `https://raw.githubusercontent.com/${owner}/${repo}/${rest.join('/')}`
    }
  }
  return parsed.toString()
}

export async function fetchDocFromUrl(rawUrl: string, signal?: AbortSignal): Promise<{ doc: Doc; sourceUrl: string }> {
  const sourceUrl = convertGithubUrl(rawUrl)
  let res: Response
  try {
    res = await fetch(sourceUrl, { signal, mode: 'cors', credentials: 'omit' })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new Error(`Could not fetch URL (CORS blocked or network error): ${sourceUrl}`)
  }

  if (res.status === 404) {
    throw new Error(`File not found (404): ${sourceUrl}`)
  }
  if (!res.ok) {
    throw new Error(`Failed to fetch URL (HTTP ${res.status}): ${sourceUrl}`)
  }

  const lenHeader = res.headers.get('content-length')
  if (lenHeader) {
    const declared = Number(lenHeader)
    if (Number.isFinite(declared) && declared > MAX_FILE_BYTES) {
      throw new Error(`File is too large (${Math.round(declared / 1024 / 1024)} MB; max ${Math.round(MAX_FILE_BYTES / 1024 / 1024)} MB)`)
    }
  }

  const bytes = await readResponseWithLimit(res, MAX_FILE_BYTES)
  let doc: Doc
  try {
    doc = await parseFileBytes(bytes)
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'invalid content'
    throw new Error(`Malformed Archboard file at ${sourceUrl}: ${reason}`)
  }
  return { doc, sourceUrl }
}

async function readResponseWithLimit(res: Response, maxBytes: number): Promise<Uint8Array> {
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer())
    if (buf.byteLength > maxBytes) {
      throw new Error(`File is too large (max ${Math.round(maxBytes / 1024 / 1024)} MB)`)
    }
    return buf
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel()
      throw new Error(`File is too large (max ${Math.round(maxBytes / 1024 / 1024)} MB)`)
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.byteLength
  }
  return out
}
