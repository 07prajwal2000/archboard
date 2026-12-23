/** The list of canvases, readable without the editor: Home imports only this. */
import { createStore, get, keys } from 'idb-keyval'

export interface DocMeta { id: string; name: string; createdAt: number; updatedAt: number; count: number }

export const kv = createStore('archboard', 'kv')
export const META_LIST_KEY = 'meta:list'
export const META_LAST_KEY = 'meta:last'
export const docKey = (id: string) => `doc:${id}`

/** Newest first, without entries whose canvas is gone. Rejects if storage cannot be read. */
export async function listRecent(): Promise<DocMeta[]> {
  const [list, stored] = await Promise.all([get<DocMeta[]>(META_LIST_KEY, kv), keys(kv)])
  const present = new Set(stored)
  return (Array.isArray(list) ? list : [])
    .filter((m) => present.has(docKey(m.id)))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export async function lastOpenedId(): Promise<string | null> {
  const id = await get<string>(META_LAST_KEY, kv)
  return id && (await get(docKey(id), kv)) !== undefined ? id : null
}
