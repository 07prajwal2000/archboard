import { create } from 'zustand'
import { addFile, useStore } from '../core/store'

export type CloudId = 'aws' | 'azure' | 'gcp'

export interface CloudIcon {
  id: string
  label: string
  /** Concise engineer-facing name (e.g. "S3", "S3 Bucket", "Cosmos DB"). Falls back to `label`. */
  short?: string
  category: string
  keywords: string[]
  svg: string
}

export function cloudDisplayName(icon: CloudIcon): string {
  return icon.short || icon.label
}

export interface CloudMeta {
  id: CloudId
  label: string
  count: number
  source: string
  terms: string
}

export interface CloudModule {
  clouds: CloudMeta[]
  loadCloud: (id: CloudId) => Promise<CloudIcon[]>
  searchCloud: (icons: CloudIcon[], query: string) => CloudIcon[]
  iconDataUrl: (icon: CloudIcon) => string
  insertCloudIcon: (icon: CloudIcon, at: { x: number; y: number }) => string[]
}

export type PackStatus = 'idle' | 'loading' | 'loaded' | 'error'

export interface CloudStoreState {
  ready: boolean
  available: boolean
  clouds: CloudMeta[]
  packs: Partial<Record<CloudId, CloudIcon[]>>
  status: Partial<Record<CloudId, PackStatus>>
  errors: Partial<Record<CloudId, string>>
  /** Folder the library panel is browsing; null at its top level. */
  folder: { id: CloudId; category: string | null } | null
}

const cloudGlobs = import.meta.glob<CloudModule>('../cloud/index.ts')

let loadedModule: CloudModule | null = null
let modulePromise: Promise<CloudModule | null> | null = null

export const useCloudStore = create<CloudStoreState>()(() => ({
  ready: false,
  available: false,
  clouds: [],
  packs: {},
  status: {},
  errors: {},
  folder: null,
}))

export function openCloudFolder(id: CloudId, category: string | null = null) {
  useCloudStore.setState({ folder: { id, category } })
  void requestCloudPack(id)
}

export async function ensureCloudModule(): Promise<CloudModule | null> {
  if (loadedModule) return loadedModule
  if (modulePromise) return modulePromise
  const loader = Object.values(cloudGlobs)[0]
  if (!loader) {
    useCloudStore.setState({ ready: true, available: false, clouds: [] })
    return null
  }
  modulePromise = loader()
    .then((mod) => {
      loadedModule = mod
      useCloudStore.setState({
        ready: true,
        available: true,
        clouds: mod.clouds ?? [],
      })
      return mod
    })
    .catch(() => {
      useCloudStore.setState({ ready: true, available: false, clouds: [] })
      modulePromise = null
      return null
    })
  return modulePromise
}

export function getLoadedCloudModule(): CloudModule | null {
  return loadedModule
}

export async function requestCloudPack(id: CloudId): Promise<CloudIcon[]> {
  const state = useCloudStore.getState()
  if (state.status[id] === 'loaded' && state.packs[id]) {
    return state.packs[id]
  }
  if (state.status[id] === 'loading') {
    return state.packs[id] ?? []
  }

  useCloudStore.setState((s) => ({
    status: { ...s.status, [id]: 'loading' },
    errors: { ...s.errors, [id]: undefined },
  }))

  const mod = await ensureCloudModule()
  if (!mod) {
    useCloudStore.setState((s) => ({
      status: { ...s.status, [id]: 'error' },
      errors: { ...s.errors, [id]: 'Cloud icon packs are not available.' },
    }))
    return []
  }

  try {
    const icons = await mod.loadCloud(id)
    useCloudStore.setState((s) => ({
      packs: { ...s.packs, [id]: icons },
      status: { ...s.status, [id]: 'loaded' },
      errors: { ...s.errors, [id]: undefined },
    }))
    return icons
  } catch (err) {
    const msg = err instanceof Error ? err.message : `Failed to load ${id.toUpperCase()} icons.`
    useCloudStore.setState((s) => ({
      status: { ...s.status, [id]: 'error' },
      errors: { ...s.errors, [id]: msg },
    }))
    return []
  }
}

/**
 * Palette order: the results, then a row for each pack that is not loaded. A provider named in the query has its row
 * first instead. No rows while the search box is empty.
 */
export function withLoadRows<T>(results: T[], rows: { id: CloudId; row: T }[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return results
  const named = (id: CloudId) => words.includes(id) || (id === 'gcp' && words.includes('google'))
  return [
    ...rows.filter((r) => named(r.id)).map((r) => r.row),
    ...results,
    ...rows.filter((r) => !named(r.id)).map((r) => r.row),
  ]
}

export function cloudIconDataUrl(icon: CloudIcon): string {
  if (loadedModule) return loadedModule.iconDataUrl(icon)
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(icon.svg)}`
}

export function filterCloudIcons(icons: CloudIcon[], query: string): CloudIcon[] {
  if (!query.trim()) return icons
  if (loadedModule) return loadedModule.searchCloud(icons, query)
  const q = query.trim().toLowerCase()
  return icons.filter(
    (ic) =>
      ic.label.toLowerCase().includes(q) ||
      ic.category.toLowerCase().includes(q) ||
      ic.keywords.some((k) => k.toLowerCase().includes(q)),
  )
}

export function insertCloudIconAt(icon: CloudIcon, at: { x: number; y: number }): string[] {
  if (!loadedModule) return []
  return loadedModule.insertCloudIcon(icon, at)
}

/** Stores or reuses a cloud icon inside doc.files and returns its `file:<id>` icon string. */
export function ensureCloudIconFileId(icon: CloudIcon): string {
  const dataUrl = cloudIconDataUrl(icon)
  const existing = Object.entries(useStore.getState().doc.files).find(
    ([, f]) => f.dataUrl === dataUrl,
  )
  if (existing) return `file:${existing[0]}`
  const id = addFile({
    name: icon.label,
    mime: 'image/svg+xml',
    dataUrl,
  })
  return `file:${id}`
}

export function groupCloudByCategory(icons: CloudIcon[]): [string, CloudIcon[]][] {
  const map = new Map<string, CloudIcon[]>()
  for (const ic of icons) {
    const list = map.get(ic.category) ?? []
    list.push(ic)
    map.set(ic.category, list)
  }
  return Array.from(map.entries())
}
