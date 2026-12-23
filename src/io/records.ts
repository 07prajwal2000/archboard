/**
 * How a canvas lies in IndexedDB: `doc:<id>` (everything but the files), `view:<id>` (viewport) and one
 * `file:<id>\n<fileId>` per embedded file. The record keeps an empty `files`, so that a tab still running the
 * previous build does not break on it, and whatever such a tab writes there is read too. Older canvases are a single `doc:<id>` with `files` inside; they are
 * read as they are and converted by their next content save.
 */
import { delMany, get, getMany, keys, promisifyRequest, set } from 'idb-keyval'
import type { Doc, FileEntry, Viewport } from '../core/types'
import { docKey, kv, META_LAST_KEY } from './meta'

type StoredDoc = Omit<Doc, 'files'> & { files?: Doc['files']; fileIds?: string[] }

const viewKey = (id: string) => `view:${id}`
const filePrefix = (docId: string) => `file:${docId}\n`
const fileKey = (docId: string, fileId: string) => filePrefix(docId) + fileId

/** File entries known to be in the database, so they are written once. */
const stored = new Map<string, FileEntry>()

/** Another tab rewrote or deleted these, so what this tab remembers no longer holds. No ids: the whole canvas. */
export function forgetFiles(docId: string, fileIds?: string[]) {
  if (fileIds) for (const f of fileIds) stored.delete(fileKey(docId, f))
  else for (const k of stored.keys()) if (k.startsWith(filePrefix(docId))) stored.delete(k)
}

export async function readDoc(id: string): Promise<Doc | undefined> {
  const record = await get<StoredDoc>(docKey(id), kv)
  if (!record) return undefined
  const { fileIds, files: inline, ...rest } = record
  const viewport = (await get<Viewport>(viewKey(id), kv)) ?? rest.viewport
  if (!fileIds) return { ...rest, files: inline ?? {}, viewport }

  const missing = fileIds.map((f) => fileKey(id, f)).filter((k) => !stored.has(k))
  if (missing.length) {
    const found = await getMany<FileEntry | undefined>(missing, kv)
    found.forEach((entry, i) => entry && stored.set(missing[i], entry))
  }
  const files: Doc['files'] = {}
  for (const f of fileIds) {
    const entry = stored.get(fileKey(id, f))
    if (entry) files[f] = entry
  }
  return { ...rest, files: { ...files, ...inline }, viewport }
}

/**
 * Writes the canvas, its new files and its viewport in one transaction, issued and committed right away so
 * that it survives the tab closing. `changed` lists the file ids that were written.
 */
export function writeDoc(doc: Doc): { changed: string[]; done: Promise<void> } {
  const { files, ...rest } = doc
  const fresh = Object.entries(files).filter(([f, entry]) => stored.get(fileKey(doc.id, f)) !== entry)
  const entries: [string, unknown][] = [
    ...fresh.map(([f, entry]): [string, unknown] => [fileKey(doc.id, f), entry]),
    [docKey(doc.id), { ...rest, files: {}, fileIds: Object.keys(files) }],
    [viewKey(doc.id), doc.viewport],
    [META_LAST_KEY, doc.id],
  ]
  const done = kv('readwrite', (store) => {
    for (const [key, value] of entries) store.put(value, key)
    store.transaction.commit?.()
    return promisifyRequest(store.transaction)
  }).then(() => {
    for (const [f, entry] of fresh) stored.set(fileKey(doc.id, f), entry)
  })
  return { changed: fresh.map(([f]) => f), done }
}

export const writeView = (id: string, viewport: Viewport) => set(viewKey(id), viewport, kv)

export async function removeDoc(id: string, alsoKeys: string[] = []): Promise<void> {
  const files = (await keys<string>(kv)).filter((k) => String(k).startsWith(filePrefix(id)))
  await delMany([docKey(id), viewKey(id), ...alsoKeys, ...files], kv)
  forgetFiles(id)
}

/** Removes files no canvas refers to. Only safe while no tab holds an undo history that could bring one back. */
export async function collectGarbage(): Promise<void> {
  const byDoc = new Map<string, string[]>()
  for (const key of await keys<string>(kv)) {
    const match = /^file:([^\n]*)\n/.exec(String(key))
    if (match) byDoc.set(match[1], [...(byDoc.get(match[1]) ?? []), key])
  }
  for (const [id, fileKeys] of byDoc) {
    const record = await get<StoredDoc>(docKey(id), kv)
    // A record in the old format next to file records was written by an outdated tab: in doubt, keep.
    if (record && !record.fileIds) continue
    const used = new Set(record?.fileIds?.map((f) => fileKey(id, f)))
    const unused = fileKeys.filter((k) => !used.has(k))
    if (unused.length) await delMany(unused, kv)
  }
}

/** Runs `whileAlone` only if no other tab is open, then marks this one as open for as long as it lives. */
export async function claimTab(whileAlone: () => Promise<void>): Promise<void> {
  const locks = globalThis.navigator?.locks
  if (!locks) return
  await locks
    .request('archboard-tab', { ifAvailable: true }, async (lock) => {
      if (lock) await whileAlone()
    })
    .catch(() => {})
  void locks.request('archboard-tab', { mode: 'shared' }, () => new Promise<never>(() => {})).catch(() => {})
}
