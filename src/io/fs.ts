import type { Doc } from '../core/types'
import { encodeBinary, isBinaryDoc, serializeJson } from './format'

export type FileFormat = 'json' | 'binary'
export type FileLinkStatus = 'unlinked' | 'linked' | 'saving' | 'needs-permission' | 'conflict' | 'error'
export type ConflictResolution = 'keep' | 'load' | 'copy'

export type PermissionMode = 'read' | 'readwrite'
export type PermissionStateLike = 'granted' | 'denied' | 'prompt'

export interface WritableLike {
  write: (data: Uint8Array | Blob | string) => Promise<void>
  close: () => Promise<void>
  abort?: () => Promise<void>
}

export interface HandleBaseLike {
  kind: 'file' | 'directory'
  name: string
  isSameEntry: (other: HandleBaseLike) => Promise<boolean>
  queryPermission?: (descriptor?: { mode?: PermissionMode }) => Promise<PermissionStateLike>
  requestPermission?: (descriptor?: { mode?: PermissionMode }) => Promise<PermissionStateLike>
}

export interface FileHandleLike extends HandleBaseLike {
  kind: 'file'
  getFile: () => Promise<File>
  createWritable: () => Promise<WritableLike>
}

export interface DirHandleLike extends HandleBaseLike {
  kind: 'directory'
  entries: () => AsyncIterable<[string, HandleBaseLike]>
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FileHandleLike>
}

export interface FileLinkRecord {
  handle: FileHandleLike
  name: string
  format: FileFormat
  lastModified: number
  size: number
  /** doc.updatedAt as of the last read from or write to disk; detects unsaved edits after refresh. */
  diskUpdatedAt?: number
}

export interface FileLinkState {
  status: FileLinkStatus
  name: string | null
  format: FileFormat | null
  supported: boolean
  error: string | null
  diskModified: number | null
  /** True when the in-memory canvas has content edits not yet written to the linked disk file. */
  unsaved: boolean
}

export interface FolderFileEntry {
  path: string
  name: string
  format: FileFormat
  handle: FileHandleLike
}

export interface FolderState {
  name: string | null
  files: FolderFileEntry[]
  truncated: boolean
  needsPermission: boolean
  error: string | null
}

export interface RecentFileEntry {
  id: string
  name: string
  format: FileFormat
  handle: FileHandleLike
  openedAt: number
}

export interface RecentFolderEntry {
  id: string
  name: string
  handle: DirHandleLike
  openedAt: number
}

interface PickerType {
  description?: string
  accept: Record<string, string[]>
}

interface FileSystemWindow {
  showOpenFilePicker?: (opts?: {
    multiple?: boolean
    excludeAcceptAllOption?: boolean
    types?: PickerType[]
  }) => Promise<FileHandleLike[]>
  showSaveFilePicker?: (opts?: {
    suggestedName?: string
    excludeAcceptAllOption?: boolean
    types?: PickerType[]
  }) => Promise<FileHandleLike>
  showDirectoryPicker?: (opts?: { mode?: PermissionMode }) => Promise<DirHandleLike>
  launchQueue?: {
    setConsumer: (consumer: (params: { files?: FileHandleLike[] }) => void | Promise<void>) => void
  }
}

function fsWindow(): FileSystemWindow | null {
  return typeof window !== 'undefined' ? (window as unknown as FileSystemWindow) : null
}

export function supportsFileSystemAccess(): boolean {
  const w = fsWindow()
  return Boolean(w && typeof w.showOpenFilePicker === 'function' && typeof w.showSaveFilePicker === 'function')
}

export function supportsDirectoryPicker(): boolean {
  const w = fsWindow()
  return Boolean(w && typeof w.showDirectoryPicker === 'function')
}

export function isArchboardFilename(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.endsWith('.archboard.json') || lower.endsWith('.archb')
}

export function formatFromFilename(name: string): FileFormat {
  return name.toLowerCase().endsWith('.archb') ? 'binary' : 'json'
}

export function detectFormat(name: string, bytes: Uint8Array): FileFormat {
  if (bytes.byteLength > 0) {
    if (isBinaryDoc(bytes)) return 'binary'
    // First non-whitespace byte '{' indicates JSON regardless of file extension.
    for (let i = 0; i < bytes.byteLength && i < 64; i++) {
      const b = bytes[i]
      if (b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d) continue
      if (b === 0x7b) return 'json'
      break
    }
  }
  return formatFromFilename(name)
}

export function safeBaseFilename(name: string): string {
  const cleaned = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim()
  return cleaned || 'untitled'
}

export function filenameForFormat(name: string, format: FileFormat): string {
  const base = safeBaseFilename(name).replace(/\.(archboard\.json|archb|json)$/i, '')
  return `${base || 'untitled'}${format === 'binary' ? '.archb' : '.archboard.json'}`
}

export function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError'
}

export async function queryHandlePermission(
  handle: HandleBaseLike,
  mode: PermissionMode = 'readwrite',
): Promise<PermissionStateLike> {
  if (typeof handle.queryPermission !== 'function') return 'granted'
  try {
    return await handle.queryPermission({ mode })
  } catch {
    return 'prompt'
  }
}

export async function requestHandlePermission(
  handle: HandleBaseLike,
  mode: PermissionMode = 'readwrite',
): Promise<PermissionStateLike> {
  if (typeof handle.requestPermission !== 'function') return 'granted'
  try {
    return await handle.requestPermission({ mode })
  } catch {
    return 'denied'
  }
}

export async function isSameHandle(a: HandleBaseLike, b: HandleBaseLike): Promise<boolean> {
  try {
    return await a.isSameEntry(b)
  } catch {
    return false
  }
}

export function hasFileChangedOnDisk(file: File, record: { lastModified: number; size: number }): boolean {
  return file.lastModified !== record.lastModified || file.size !== record.size
}

const textEncoder = new TextEncoder()

export async function serializeDocForFormat(doc: Doc, format: FileFormat): Promise<Uint8Array> {
  if (format === 'binary') return encodeBinary(doc)
  return textEncoder.encode(serializeJson(doc))
}

export async function writeHandleAtomic(
  handle: FileHandleLike,
  bytes: Uint8Array,
): Promise<{ lastModified: number; size: number }> {
  const writable = await handle.createWritable()
  try {
    await writable.write(bytes)
    await writable.close()
  } catch (err) {
    try {
      await writable.abort?.()
    } catch {
      // Ignore abort errors after a failed write.
    }
    throw err
  }
  const written = await handle.getFile()
  return { lastModified: written.lastModified, size: written.size }
}

/** Serializes writes across tabs when Web Locks is available, falling back to direct execution. */
export async function withFileLock<T>(lockName: string, fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
    return navigator.locks.request(`archboard:${lockName}`, fn)
  }
  return fn()
}

export async function pickOpenFiles(): Promise<FileHandleLike[] | null> {
  const w = fsWindow()
  if (!w || typeof w.showOpenFilePicker !== 'function') return null
  return w.showOpenFilePicker({
    multiple: true,
    types: [
      {
        description: 'Archboard diagrams',
        accept: {
          'application/json': ['.archboard.json', '.json'],
          'application/x-archboard': ['.archb'],
        },
      },
      {
        description: 'Images',
        accept: {
          'image/png': ['.png'],
          'image/jpeg': ['.jpg', '.jpeg'],
          'image/webp': ['.webp'],
          'image/gif': ['.gif'],
          'image/svg+xml': ['.svg'],
        },
      },
    ],
  })
}

export async function pickSaveFile(suggestedName: string, preferredFormat: FileFormat): Promise<FileHandleLike | null> {
  const w = fsWindow()
  if (!w || typeof w.showSaveFilePicker !== 'function') return null
  const jsonType: PickerType = {
    description: 'Archboard JSON (.archboard.json)',
    accept: { 'application/json': ['.archboard.json', '.json'] },
  }
  const binType: PickerType = {
    description: 'Archboard binary (.archb)',
    accept: { 'application/x-archboard': ['.archb'] },
  }
  return w.showSaveFilePicker({
    suggestedName: filenameForFormat(suggestedName, preferredFormat),
    types: preferredFormat === 'binary' ? [binType, jsonType] : [jsonType, binType],
  })
}

export async function pickDirectory(): Promise<DirHandleLike | null> {
  const w = fsWindow()
  if (!w || typeof w.showDirectoryPicker !== 'function') return null
  return w.showDirectoryPicker({ mode: 'readwrite' })
}

export function registerLaunchConsumer(onFiles: (handles: FileHandleLike[]) => void): boolean {
  const w = fsWindow()
  if (!w || !w.launchQueue || typeof w.launchQueue.setConsumer !== 'function') return false
  w.launchQueue.setConsumer((params) => {
    const files = Array.isArray(params?.files) ? params.files : []
    if (files.length) onFiles(files)
  })
  return true
}

const SKIP_DIRS = new Set(['node_modules'])

/** Recursively lists .archboard.json and .archb files, skipping dot folders and node_modules. */
export async function scanFolder(
  dir: DirHandleLike,
  opts: { maxFiles?: number; maxDepth?: number } = {},
): Promise<{ files: FolderFileEntry[]; truncated: boolean }> {
  const maxFiles = opts.maxFiles ?? 200
  const maxDepth = opts.maxDepth ?? 10
  const files: FolderFileEntry[] = []
  let truncated = false

  async function walk(current: DirHandleLike, prefix: string, depth: number): Promise<void> {
    if (truncated || depth > maxDepth) return
    for await (const [name, entry] of current.entries()) {
      if (files.length >= maxFiles) {
        truncated = true
        return
      }
      if (entry.kind === 'directory') {
        if (name.startsWith('.') || SKIP_DIRS.has(name)) continue
        await walk(entry as DirHandleLike, prefix ? `${prefix}/${name}` : name, depth + 1)
      } else if (entry.kind === 'file' && isArchboardFilename(name)) {
        files.push({
          path: prefix ? `${prefix}/${name}` : name,
          name,
          format: formatFromFilename(name),
          handle: entry as FileHandleLike,
        })
      }
    }
  }

  await walk(dir, '', 0)
  files.sort((a, b) => a.path.localeCompare(b.path))
  return { files, truncated }
}

/**
 * Synchronously captures file handles (via getAsFileSystemHandle) and File fallbacks
 * from a drop DataTransfer before any async tick invalidates the DataTransfer items.
 */
export function captureDropTransfer(dt: DataTransfer): {
  handlePromises: Promise<HandleBaseLike | null>[]
  fallbackFiles: File[]
} {
  const handlePromises: Promise<HandleBaseLike | null>[] = []
  const items = dt.items ? Array.from(dt.items) : []
  for (const item of items) {
    if (item.kind !== 'file') continue
    const getter = (item as DataTransferItem & { getAsFileSystemHandle?: () => Promise<HandleBaseLike | null> })
      .getAsFileSystemHandle
    if (typeof getter === 'function') {
      try {
        handlePromises.push(Promise.resolve(getter.call(item)).catch(() => null))
      } catch {
        // Ignore individual item errors.
      }
    }
  }
  const fallbackFiles = dt.files ? Array.from(dt.files) : []
  return { handlePromises, fallbackFiles }
}

export function isFileHandle(h: HandleBaseLike | null): h is FileHandleLike {
  return Boolean(h && h.kind === 'file')
}

export function isDirHandle(h: HandleBaseLike | null): h is DirHandleLike {
  return Boolean(h && h.kind === 'directory')
}
