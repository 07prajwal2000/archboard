import { addElements } from '../core/commands'
import { addFile, beginGesture, cancelGesture, commitGesture, useStore } from '../core/store'
import { nodeAlign } from '../shapes'

export type CloudId = 'aws' | 'azure' | 'gcp'

export interface CloudIcon {
  id: string
  label: string
  short: string
  category: string
  keywords: string[]
  svg: string
}

export interface CloudMeta {
  id: CloudId
  label: string
  count: number
  source: string
  terms: string
}

/** Small metadata kept in the main bundle; icon JSON packs are fetched lazily from ./clouds/. */
export const clouds: CloudMeta[] = [
  {
    id: 'aws',
    label: 'AWS',
    count: 810,
    source: 'https://aws.amazon.com/architecture/icons/',
    terms: 'https://aws.amazon.com/trademark-guidelines/',
  },
  {
    id: 'azure',
    label: 'Azure',
    count: 721,
    source: 'https://learn.microsoft.com/en-us/azure/architecture/icons/',
    terms: 'https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks',
  },
  {
    id: 'gcp',
    label: 'Google Cloud',
    count: 250,
    source: 'https://cloud.google.com/icons',
    terms: 'https://about.google/brand-resource-center/brand-terms/',
  },
]

const packCache = new Map<CloudId, CloudIcon[]>()
const inFlight = new Map<CloudId, Promise<CloudIcon[]>>()
const dataUrlCache = new Map<string, string>()

const textEncoder = new TextEncoder()

function bytesToBase64(bytes: Uint8Array): string {
  const chunk = 0x8000
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunk)))
  }
  return btoa(parts.join(''))
}

/** Fetches a cloud icon pack once and caches it in memory; clears failed requests so retry works. */
export async function loadCloud(id: CloudId): Promise<CloudIcon[]> {
  const cached = packCache.get(id)
  if (cached) return cached

  const existing = inFlight.get(id)
  if (existing) return existing

  const promise = fetch(`./clouds/${id}.json`)
    .then(async (res) => {
      if (!res.ok) throw new Error(`Failed to load ${id.toUpperCase()} icons (HTTP ${res.status})`)
      const data: unknown = await res.json()
      if (!Array.isArray(data)) throw new Error(`Invalid ${id.toUpperCase()} icon pack format`)
      const icons = data as CloudIcon[]
      packCache.set(id, icons)
      return icons
    })
    .finally(() => {
      inFlight.delete(id)
    })

  inFlight.set(id, promise)
  return promise
}

/** Returns a base64 SVG data URL for safe rendering inside <img>/<image> (never inlined). */
export function iconDataUrl(icon: CloudIcon): string {
  const cached = dataUrlCache.get(icon.id)
  if (cached) return cached
  const url = `data:image/svg+xml;base64,${bytesToBase64(textEncoder.encode(icon.svg))}`
  dataUrlCache.set(icon.id, url)
  return url
}

function tierBonus(category: string): number {
  const c = category.toLowerCase()
  if (c === 'legacy products') return 0
  if (c === 'groups') return 5
  if (c === 'categories') return 15
  if (c.startsWith('resources:')) return 25
  return 60
}

function wordsOf(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

/**
 * Ranks cloud icons by: exact short/abbreviation > prefix > word match > substring/keyword,
 * with services before resources, resources before categories and groups.
 */
export function searchCloud(icons: CloudIcon[], query: string): CloudIcon[] {
  const q = query.trim().toLowerCase()
  if (!q) return icons
  const terms = q.split(/\s+/).filter(Boolean)
  const scored: { icon: CloudIcon; score: number }[] = []

  for (const icon of icons) {
    const short = (icon.short || icon.label).toLowerCase()
    const shortWords = wordsOf(short)
    const label = icon.label.toLowerCase()
    const labelWords = wordsOf(label)
    const category = icon.category.toLowerCase()
    const kws = icon.keywords
    const tier = tierBonus(icon.category)

    let score = 0
    let matchedAll = true

    if (short === q) {
      score += 1000
    } else if (label === q) {
      score += 900
    } else if (short.startsWith(q)) {
      score += 700
    } else if (label.startsWith(q)) {
      score += 600
    }

    for (const term of terms) {
      if (short === term) {
        score += 500
      } else if (shortWords.includes(term)) {
        score += 360
      } else if (short.startsWith(term)) {
        score += 320
      } else if (labelWords.includes(term)) {
        score += 260
      } else if (kws.includes(term)) {
        score += 240
      } else if (short.includes(term)) {
        score += 160
      } else if (label.includes(term)) {
        score += 140
      } else if (kws.some((k) => k.startsWith(term))) {
        score += 110
      } else if (kws.some((k) => k.includes(term))) {
        score += 80
      } else if (category.includes(term)) {
        score += 40
      } else {
        matchedAll = false
        break
      }
    }

    if (matchedAll) {
      scored.push({ icon, score: score + tier })
    }
  }

  scored.sort((a, b) =>
    b.score - a.score ||
    (a.icon.short || a.icon.label).length - (b.icon.short || b.icon.label).length ||
    (a.icon.short || a.icon.label).localeCompare(b.icon.short || b.icon.label),
  )
  return scored.map((s) => s.icon)
}

/**
 * Inserts a cloud icon as a labelled node at `at` in a single undo step.
 * Stores the icon SVG in `doc.files` as a base64 data URL (reusing an existing identical entry).
 */
export function insertCloudIcon(icon: CloudIcon, at: { x: number; y: number }): string[] {
  const dataUrl = iconDataUrl(icon)
  const w = 180
  const h = 64

  // A caller (a drop into a frame) may already hold a gesture; it then owns the undo step.
  const own = !useStore.getState().gesture
  if (own) beginGesture()
  try {
    const existingFiles = useStore.getState().doc.files
    let fileId: string | null = null
    for (const [id, entry] of Object.entries(existingFiles)) {
      if (entry.dataUrl === dataUrl) {
        fileId = id
        break
      }
    }
    if (!fileId) {
      fileId = addFile({
        name: `${icon.label}.svg`,
        mime: 'image/svg+xml',
        dataUrl,
      })
    }
    const ids = addElements([
      {
        type: 'node',
        kind: 'service',
        text: icon.short || icon.label,
        subtitle: icon.label,
        icon: `file:${fileId}`,
        x: Math.round(at.x - w / 2),
        y: Math.round(at.y - h / 2),
        w,
        h,
        props: {},
        style: { align: nodeAlign() },
      },
    ])
    if (own) commitGesture()
    return ids
  } catch (err) {
    if (own) cancelGesture()
    throw err
  }
}
