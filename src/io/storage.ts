import { get, keys, set, update } from 'idb-keyval'
import { create } from 'zustand'
import { addElements } from '../core/commands'
import { addFile, beginGesture, cancelGesture, change, commitGesture, emptyDoc, loadDoc, newId, useStore } from '../core/store'
import type { Doc } from '../core/types'
import { fitViewport } from '../canvas'
import { initAgent } from './agent'
import { createSaver } from './autosave'
import { kv, lastOpenedId, listRecent, META_LAST_KEY, META_LIST_KEY, type DocMeta } from './meta'
import { pickFiles, saveDocAsDownload } from './export'
import { parseFileBytes } from './format'
import {
  captureDropTransfer,
  detectFormat,
  filenameForFormat,
  formatFromFilename,
  hasFileChangedOnDisk,
  isAbortError,
  isDirHandle,
  isFileHandle,
  isSameHandle,
  pickDirectory,
  pickOpenFiles,
  pickSaveFile,
  queryHandlePermission,
  registerLaunchConsumer,
  requestHandlePermission,
  scanFolder,
  serializeDocForFormat,
  supportsDirectoryPicker,
  supportsFileSystemAccess,
  withFileLock,
  writeHandleAtomic,
  type ConflictResolution,
  type DirHandleLike,
  type FileFormat,
  type FileHandleLike,
  type FileLinkRecord,
  type FileLinkState,
  type FolderFileEntry,
  type FolderState,
  type RecentFileEntry,
  type RecentFolderEntry,
} from './fs'
import { getImageDimensions, isImageFile, readImage } from './images'
import { claimTab, collectGarbage, forgetFiles, readDoc, removeDoc, writeDoc, writeView } from './records'
import { convertGithubUrl, fetchDocFromUrl } from './url'

export type { DocMeta }
export type SaveState = 'saved' | 'edited' | 'saving' | 'error'

interface SourceRecord { docId: string; updatedAt: number }
type SyncMessage =
  | { type: 'saved'; docId: string; updatedAt: number; files: string[]; tabId: string }
  | { type: 'deleted'; docId: string; tabId: string }
  | { type: 'file-written'; docId: string; lastModified: number; size: number; updatedAt: number; tabId: string }
  | { type: 'disk-autosave'; enabled: boolean; tabId: string }

const META_SOURCES_KEY = 'meta:sources'
const META_RECENT_FILES_KEY = 'meta:recents:files'
const META_RECENT_FOLDERS_KEY = 'meta:recents:folders'
const DISK_AUTOSAVE_KEY = 'archboard-disk-autosave'
const HANDLE_PREFIX = 'handle:'
const SAVE_WAIT_MS = 2000
const DISK_SAVE_WAIT_MS = 3000
/** "Saving" stays up at least this long, so a quick write does not flash. */
const SAVING_SHOWN_MS = 400
const MAX_RECENT_FILES = 12
const MAX_RECENT_FOLDERS = 8
const CHANNEL_NAME = 'archboard-sync-2'

const tabId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
  ? crypto.randomUUID()
  : Math.random().toString(36).slice(2)

const useSaveStore = create<{ state: SaveState; error: string | null }>()(() => ({
  state: 'saved',
  error: null,
}))

function readDiskAutosavePref(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(DISK_AUTOSAVE_KEY) !== '0'
    }
  } catch {
    // Ignore storage access errors in restricted contexts.
  }
  return true
}

const useDiskAutosaveStore = create<{ enabled: boolean }>()(() => ({
  enabled: readDiskAutosavePref(),
}))

const useLinkStore = create<FileLinkState>()(() => ({
  status: 'unlinked',
  name: null,
  format: null,
  supported: supportsFileSystemAccess(),
  error: null,
  diskModified: null,
  unsaved: false,
}))

const useFolderStore = create<FolderState>()(() => ({
  name: null,
  files: [],
  truncated: false,
  needsPermission: false,
  error: null,
}))

const useRecentsStore = create<{ files: RecentFileEntry[]; folders: RecentFolderEntry[] }>()(() => ({
  files: [],
  folders: [],
}))

export const useSaveState = (): SaveState => useSaveStore((s) => s.state)
export const useSaveError = (): string | null => useSaveStore((s) => s.error)
export const useFileLink = (): FileLinkState => useLinkStore((s) => s)
export const getFileLinkState = (): FileLinkState => useLinkStore.getState()
export const useDiskAutosave = (): boolean => useDiskAutosaveStore((s) => s.enabled)
export const isDiskAutosaveEnabled = (): boolean => useDiskAutosaveStore.getState().enabled
export const useFolderState = (): FolderState => useFolderStore((s) => s)
export const useRecents = (): { files: RecentFileEntry[]; folders: RecentFolderEntry[] } => useRecentsStore((s) => s)

function applyDiskAutosaveSetting(enabled: boolean) {
  if (useDiskAutosaveStore.getState().enabled === enabled) return
  useDiskAutosaveStore.setState({ enabled })
  // Turning autosave back on flushes pending edits using the normal conflict check.
  if (enabled) void saveDisk()
  else diskSaver.cancel()
  updateGuard()
}

export function setDiskAutosave(enabled: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (enabled) window.localStorage.removeItem(DISK_AUTOSAVE_KEY)
      else window.localStorage.setItem(DISK_AUTOSAVE_KEY, '0')
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  applyDiskAutosaveSetting(enabled)
  broadcast({ type: 'disk-autosave', enabled, tabId })
}

function setSaveStatus(state: SaveState, error: string | null = null) {
  const now = useSaveStore.getState()
  if (now.state !== state || now.error !== error) useSaveStore.setState({ state, error })
}

function setLinkState(patch: Partial<FileLinkState>) {
  useLinkStore.setState({ ...useLinkStore.getState(), ...patch, supported: supportsFileSystemAccess() })
  updateGuard()
}

function notify(message: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('archboard:notice', { detail: { message } }))
  }
}

function formatStorageError(err: unknown): string {
  if (err instanceof DOMException && err.name === 'QuotaExceededError') {
    return 'Storage quota exceeded. Delete unused canvases or export your work.'
  }
  if (err instanceof Error) return `Save failed: ${err.message}`
  return 'Save failed due to a storage error.'
}

function isPermissionError(err: unknown): boolean {
  return err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'SecurityError')
}

function metaOf(doc: Doc): DocMeta {
  return {
    id: doc.id,
    name: doc.name,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    count: doc.elements.length,
  }
}

function sortMetas(list: DocMeta[]): DocMeta[] {
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt)
}

async function readMetaList(): Promise<DocMeta[]> {
  try {
    return await listRecent()
  } catch (err) {
    setSaveStatus('error', formatStorageError(err))
    return []
  }
}

async function writeMetaList(list: DocMeta[]): Promise<void> {
  await set(META_LIST_KEY, sortMetas(list), kv)
}

function upsertMeta(doc: Doc): Promise<void> {
  const meta = metaOf(doc)
  // Read and write in one transaction, so another tab's entry is not lost.
  return update<DocMeta[]>(META_LIST_KEY, (list = []) => sortMetas([...list.filter((m) => m.id !== doc.id), meta]), kv)
}

async function readSources(): Promise<Record<string, SourceRecord>> {
  try {
    const raw = await get<Record<string, SourceRecord>>(META_SOURCES_KEY, kv)
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  } catch {
    return {}
  }
}

async function loadRecents(): Promise<void> {
  const [files, folders] = await Promise.all([
    get<RecentFileEntry[]>(META_RECENT_FILES_KEY, kv).catch(() => undefined),
    get<RecentFolderEntry[]>(META_RECENT_FOLDERS_KEY, kv).catch(() => undefined),
  ])
  useRecentsStore.setState({
    files: Array.isArray(files) ? files : [],
    folders: Array.isArray(folders) ? folders : [],
  })
}

async function recordRecentFile(handle: FileHandleLike, name: string, format: FileFormat): Promise<void> {
  const prev = useRecentsStore.getState().files
  const kept: RecentFileEntry[] = []
  for (const item of prev) {
    if (!(await isSameHandle(item.handle, handle))) kept.push(item)
  }
  const next = [{ id: newId(), name, format, handle, openedAt: Date.now() }, ...kept].slice(0, MAX_RECENT_FILES)
  useRecentsStore.setState({ files: next })
  await set(META_RECENT_FILES_KEY, next, kv).catch(() => {})
}

async function recordRecentFolder(handle: DirHandleLike): Promise<void> {
  const prev = useRecentsStore.getState().folders
  const kept: RecentFolderEntry[] = []
  for (const item of prev) {
    if (!(await isSameHandle(item.handle, handle))) kept.push(item)
  }
  const next = [{ id: newId(), name: handle.name, handle, openedAt: Date.now() }, ...kept].slice(0, MAX_RECENT_FOLDERS)
  useRecentsStore.setState({ folders: next })
  await set(META_RECENT_FOLDERS_KEY, next, kv).catch(() => {})
}

function syncUrlDocId(id: string, replace = false) {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (url.searchParams.get('c') === id && !url.searchParams.has('url')) return
  url.searchParams.delete('url')
  url.searchParams.set('c', id)
  if (replace) window.history.replaceState({ docId: id }, '', url)
  else window.history.pushState({ docId: id }, '', url)
}

let channel: BroadcastChannel | null = null
let diskWriteChain: Promise<void> = Promise.resolve()
let booting: Promise<void> | null = null
let unsubscribeStore: (() => void) | null = null
let unsubscribeAgent: (() => void) | null = null

/** What the store held last, to see what a change touched. */
let trackedDocId = ''
let trackedElements: Doc['elements'] | null = null
let trackedFiles: Doc['files'] | null = null
let trackedName = ''
let trackedViewport: Doc['viewport'] | null = null
/** What the browser database and the linked file hold, so an unchanged canvas is not written again. */
type Content = Pick<Doc, 'elements' | 'files' | 'name'>
let inDatabase: Content | null = null
let onDisk: Content | null = null
let storedViewport: Doc['viewport'] | null = null
let dirtyContent = false
let dirtyDisk = false
let lastSavedUpdatedAt = 0
let handlingRemote = false
/** Database writes of content that have not finished. */
const writes = new Set<Promise<unknown>>()
let savingSince = 0
let guarding = false

let activeLink: FileLinkRecord | null = null
let activeLinkDocId = ''
let activeFolder: DirHandleLike | null = null

const gestureOpen = () => useStore.getState().gesture !== null
const contentSaver = createSaver(SAVE_WAIT_MS, () => saveContent(), gestureOpen)
const viewSaver = createSaver(SAVE_WAIT_MS, () => saveView(), gestureOpen)
const diskSaver = createSaver(DISK_SAVE_WAIT_MS, () => void saveDisk(), gestureOpen)

const contentOf = ({ elements, files, name }: Doc): Content => ({ elements, files, name })
const holds = (kept: Content | null, doc: Doc) =>
  !!kept && kept.elements === doc.elements && kept.files === doc.files && kept.name === doc.name

function markCleanFrom(doc: Doc) {
  contentSaver.cancel()
  viewSaver.cancel()
  diskSaver.cancel()
  trackedDocId = doc.id
  trackedElements = doc.elements
  trackedFiles = doc.files
  trackedName = doc.name
  trackedViewport = doc.viewport
  inDatabase = contentOf(doc)
  onDisk = contentOf(doc)
  storedViewport = doc.viewport
  dirtyContent = false
  dirtyDisk = false
  lastSavedUpdatedAt = doc.updatedAt
  updateGuard()
}

/** Replaces the open canvas with one that needs no saving, after writing what the old one still has. */
function show(doc: Doc) {
  saveContent()
  saveView()
  handlingRemote = true
  try {
    loadDoc(doc)
    markCleanFrom(doc)
  } finally {
    handlingRemote = false
  }
}

function hasUnsavedDiskEdits(): boolean {
  const doc = useStore.getState().doc
  return (
    dirtyDisk ||
    doc.id !== trackedDocId ||
    doc.elements !== trackedElements ||
    doc.files !== trackedFiles ||
    doc.name !== trackedName
  )
}

function resetLinkState() {
  diskSaver.cancel()
  activeLink = null
  activeLinkDocId = ''
  setLinkState({ status: 'unlinked', name: null, format: null, error: null, diskModified: null, unsaved: false })
}

function broadcast(msg: SyncMessage) {
  try {
    channel?.postMessage(msg)
  } catch {
    // BroadcastChannel can fail if closed during teardown.
  }
}

async function persistHandleRecord(docId: string, record: FileLinkRecord): Promise<void> {
  await set(HANDLE_PREFIX + docId, record, kv).catch(() => {})
}

async function hydrateLinkForDoc(docId: string): Promise<void> {
  diskSaver.cancel()
  const record = await get<FileLinkRecord>(HANDLE_PREFIX + docId, kv).catch(() => undefined)
  if (useStore.getState().doc.id !== docId) return
  if (!record || !record.handle) {
    resetLinkState()
    return
  }
  activeLink = record
  activeLinkDocId = docId
  const currentDoc = useStore.getState().doc
  const hasPendingEdits = record.diskUpdatedAt !== undefined && currentDoc.updatedAt !== record.diskUpdatedAt
  dirtyDisk = hasPendingEdits
  if (hasPendingEdits) onDisk = null
  updateGuard()
  const perm = await queryHandlePermission(record.handle, 'readwrite')
  if (useStore.getState().doc.id !== docId) return
  if (perm === 'granted') {
    setLinkState({
      status: 'linked',
      name: record.name,
      format: record.format,
      error: null,
      diskModified: null,
      unsaved: hasPendingEdits,
    })
    if (hasPendingEdits) diskSaver.touch()
    void checkDiskForChanges()
  } else {
    setLinkState({
      status: 'needs-permission',
      name: record.name,
      format: record.format,
      error: null,
      diskModified: null,
      unsaved: hasPendingEdits,
    })
  }
}

async function findExistingDocForHandle(handle: FileHandleLike): Promise<string | null> {
  try {
    const allKeys = await keys<string>(kv)
    for (const k of allKeys) {
      if (typeof k !== 'string' || !k.startsWith(HANDLE_PREFIX)) continue
      const record = await get<FileLinkRecord>(k, kv).catch(() => undefined)
      if (record?.handle && (await isSameHandle(record.handle, handle))) {
        return k.slice(HANDLE_PREFIX.length)
      }
    }
  } catch {
    // Ignore IDB enumeration failures.
  }
  return null
}

/** Writes a canvas to the browser database now. */
function persist(doc: Doc): Promise<boolean> {
  const open = () => useStore.getState().doc
  if (holds(contentOf(open()), doc) && open().id === doc.id) {
    contentSaver.cancel()
    dirtyContent = false
    inDatabase = contentOf(doc)
    storedViewport = doc.viewport
  }
  savingSince = Date.now()
  setSaveStatus('saving')
  const failed = (err: unknown) => {
    setSaveStatus('error', formatStorageError(err))
    if (open().id === doc.id) {
      // Still unsaved: the next change or flush tries again.
      dirtyContent = true
      inDatabase = null
    }
    return false
  }
  let job: Promise<boolean>
  try {
    const { changed, done } = writeDoc(doc)
    job = done
      .then(() => upsertMeta(doc))
      .then(() => {
        if (open().id === doc.id) lastSavedUpdatedAt = doc.updatedAt
        broadcast({ type: 'saved', docId: doc.id, updatedAt: doc.updatedAt, files: changed, tabId })
        return true
      })
      .catch(failed)
  } catch (err) {
    job = Promise.resolve(failed(err))
  }
  writes.add(job)
  updateGuard()
  void job.then(() => {
    writes.delete(job)
    showSaved()
    updateGuard()
  })
  return job
}

function showSaved() {
  if (writes.size || useSaveStore.getState().state === 'error') return
  const wait = savingSince + SAVING_SHOWN_MS - Date.now()
  if (wait > 0) setTimeout(showSaved, wait)
  else setSaveStatus(dirtyContent ? 'edited' : 'saved')
}

function saveContent(): void {
  contentSaver.cancel()
  if (!dirtyContent) return
  const doc = useStore.getState().doc
  if (holds(inDatabase, doc)) {
    // Edited and undone again: nothing to write.
    dirtyContent = false
    showSaved()
    updateGuard()
  } else void persist(doc)
}

function saveView(): void {
  viewSaver.cancel()
  const doc = useStore.getState().doc
  const { x, y, zoom } = doc.viewport
  if (doc.id !== trackedDocId || (storedViewport?.x === x && storedViewport.y === y && storedViewport.zoom === zoom)) return
  storedViewport = doc.viewport
  void writeView(doc.id, doc.viewport).catch((err) => setSaveStatus('error', formatStorageError(err)))
}

/** Edits that disk autosave still has to write. */
function diskPending(): boolean {
  return dirtyDisk && isDiskAutosaveEnabled() && !!activeLink && activeLinkDocId === useStore.getState().doc.id
}

async function saveDisk(): Promise<void> {
  diskSaver.cancel()
  if (!diskPending() || useLinkStore.getState().status !== 'linked') return
  const doc = useStore.getState().doc
  if (!holds(onDisk, doc)) {
    await writeLinkedFile(doc)
    return
  }
  dirtyDisk = false
  activeLink = { ...activeLink!, diskUpdatedAt: doc.updatedAt }
  setLinkState({ unsaved: false })
  await persistHandleRecord(doc.id, activeLink)
}

/** Writes what has not reached the browser database. */
function flushLocal(): Promise<void> {
  saveContent()
  saveView()
  return Promise.all(writes).then(() => {})
}

/** Saves everything that is due now, the linked file included when disk autosave is on. */
export function flushSave(): Promise<void> {
  const local = flushLocal()
  const disk = saveDisk()
  return Promise.all([local, disk, diskWriteChain]).then(() => {})
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  // The browser's own leave dialog; it allows no text or buttons of ours.
  event.preventDefault()
  event.returnValue = ''
  void flushSave()
  // Timers wait while that dialog is up, so this runs only if the user stays.
  setTimeout(async () => {
    notify('Saving is finishing…')
    await flushSave()
    notify(unsavedWork()
      ? 'Some changes could not be saved yet. Check the save status before closing.'
      : 'Everything is saved. You can close the tab.')
  }, 0)
}

const unsavedWork = () => dirtyContent || writes.size > 0 || diskPending()
export const hasUnsavedWork = (): boolean => unsavedWork()

/** After a flush: why leaving the page would lose a save, or null. A file that only waits for permission is not a failure. */
export function saveFailure(): string | null {
  if (dirtyContent) return useSaveStore.getState().error ?? 'Changes could not be saved.'
  const { status, error } = useLinkStore.getState()
  return diskPending() && (status === 'error' || status === 'conflict') ? (error ?? 'The file could not be saved.') : null
}

/** The close warning is attached only while there is something to lose. */
function updateGuard() {
  if (typeof window === 'undefined' || unsavedWork() === guarding) return
  guarding = !guarding
  if (guarding) window.addEventListener?.('beforeunload', onBeforeUnload)
  else window.removeEventListener?.('beforeunload', onBeforeUnload)
}

async function reloadFromActiveHandle(file: File, record: FileLinkRecord, notice?: string): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const parsed = await parseFileBytes(bytes)
  const format = detectFormat(file.name, bytes)
  const current = useStore.getState().doc
  const next: Doc = {
    ...parsed,
    id: current.id,
    viewport: current.viewport,
  }
  show(next)
  const updatedRecord: FileLinkRecord = {
    handle: record.handle,
    name: file.name,
    format,
    lastModified: file.lastModified,
    size: file.size,
    diskUpdatedAt: next.updatedAt,
  }
  activeLink = updatedRecord
  activeLinkDocId = next.id
  await persistHandleRecord(next.id, updatedRecord)
  await persist(next)
  setLinkState({ status: 'linked', name: file.name, format, error: null, diskModified: null, unsaved: false })
  if (notice) notify(notice)
}

function writeLinkedFile(docSnapshot: Doc, opts: { force?: boolean } = {}): Promise<boolean> {
  diskSaver.cancel()
  const run = async (): Promise<boolean> => {
    const link = activeLink
    if (!link || activeLinkDocId !== docSnapshot.id) return false
    const perm = await queryHandlePermission(link.handle, 'readwrite')
    if (perm !== 'granted') {
      setLinkState({ status: 'needs-permission', error: null })
      return false
    }

    return withFileLock(`file:${docSnapshot.id}`, async () => {
      const currentLink = activeLink
      if (!currentLink || activeLinkDocId !== docSnapshot.id) return false
      try {
        const diskFile = await currentLink.handle.getFile()
        if (!opts.force && hasFileChangedOnDisk(diskFile, currentLink)) {
          if (!hasUnsavedDiskEdits()) {
            await reloadFromActiveHandle(diskFile, currentLink, `Reloaded "${currentLink.name}" from disk.`)
            return true
          }
          setLinkState({
            status: 'conflict',
            diskModified: diskFile.lastModified,
            error: 'File changed on disk while you have unsaved edits.',
          })
          notify(`"${currentLink.name}" changed on disk. Choose keep mine, load theirs, or save a copy.`)
          return false
        }

        setLinkState({ status: 'saving', error: null })
        const bytes = await serializeDocForFormat(docSnapshot, currentLink.format)
        const meta = await writeHandleAtomic(currentLink.handle, bytes)
        const updatedRecord: FileLinkRecord = {
          ...currentLink,
          lastModified: meta.lastModified,
          size: meta.size,
          diskUpdatedAt: docSnapshot.updatedAt,
        }
        activeLink = updatedRecord
        let stillUnsaved = false
        if (useStore.getState().doc.id === docSnapshot.id && useStore.getState().doc.updatedAt === docSnapshot.updatedAt) {
          dirtyDisk = false
          trackedElements = docSnapshot.elements
          trackedFiles = docSnapshot.files
          trackedName = docSnapshot.name
        } else {
          stillUnsaved = hasUnsavedDiskEdits()
        }
        onDisk = contentOf(docSnapshot)
        await persistHandleRecord(docSnapshot.id, updatedRecord)
        setLinkState({
          status: 'linked',
          name: updatedRecord.name,
          format: updatedRecord.format,
          error: null,
          diskModified: null,
          unsaved: stillUnsaved,
        })
        broadcast({
          type: 'file-written',
          docId: docSnapshot.id,
          lastModified: meta.lastModified,
          size: meta.size,
          updatedAt: docSnapshot.updatedAt,
          tabId,
        })
        return true
      } catch (err) {
        if (isPermissionError(err)) {
          setLinkState({ status: 'needs-permission', error: 'Write permission lapsed. Reconnect to continue saving.' })
          return false
        }
        const msg = err instanceof Error ? err.message : 'Failed to write file to disk.'
        setLinkState({ status: 'error', error: msg })
        notify(`Could not save "${currentLink.name}": ${msg}`)
        return false
      }
    })
  }

  let ok = false
  diskWriteChain = diskWriteChain.then(async () => {
    ok = await run()
  })
  return diskWriteChain.then(() => ok)
}

export async function checkDiskForChanges(): Promise<void> {
  const link = activeLink
  const docId = useStore.getState().doc.id
  if (!link || activeLinkDocId !== docId) return
  if (useLinkStore.getState().status === 'saving') return
  const perm = await queryHandlePermission(link.handle, 'read')
  if (perm !== 'granted') {
    setLinkState({ status: 'needs-permission' })
    return
  }
  try {
    const file = await link.handle.getFile()
    if (!hasFileChangedOnDisk(file, link)) {
      if (useLinkStore.getState().status === 'conflict') {
        setLinkState({ status: 'linked', error: null, diskModified: null })
      }
      return
    }
    if (!hasUnsavedDiskEdits()) {
      await reloadFromActiveHandle(file, link, `Reloaded changes from "${link.name}".`)
    } else {
      setLinkState({
        status: 'conflict',
        diskModified: file.lastModified,
        error: 'File changed on disk while you have unsaved edits.',
      })
      notify(`"${link.name}" changed on disk. Choose keep mine, load theirs, or save a copy.`)
    }
  } catch (err) {
    if (isPermissionError(err)) {
      setLinkState({ status: 'needs-permission' })
    }
  }
}

function onStoreChange(state: { doc: Doc; gesture: unknown }, before: { gesture: unknown }) {
  const { doc } = state
  if (handlingRemote) return

  if (doc.id !== trackedDocId) {
    markCleanFrom(doc)
    return
  }

  const contentChanged =
    doc.elements !== trackedElements ||
    doc.files !== trackedFiles ||
    doc.name !== trackedName

  if (contentChanged) {
    trackedElements = doc.elements
    trackedFiles = doc.files
    trackedName = doc.name
    dirtyContent = true
    dirtyDisk = true
    setSaveStatus('edited')
    const linked = !!activeLink && activeLinkDocId === doc.id
    if (linked && !useLinkStore.getState().unsaved) setLinkState({ unsaved: true })
    contentSaver.touch()
    if (linked && isDiskAutosaveEnabled()) diskSaver.touch()
    updateGuard()
  }
  if (doc.viewport !== trackedViewport) {
    trackedViewport = doc.viewport
    viewSaver.touch()
  }
  // Nothing is written during a gesture; what it left behind is due once it ends.
  if (before.gesture && !state.gesture) {
    contentSaver.kick()
    viewSaver.kick()
    diskSaver.kick()
  }
}

async function handleSyncMessage(msg: SyncMessage) {
  if (!msg || msg.tabId === tabId) return

  if (msg.type === 'disk-autosave') {
    applyDiskAutosaveSetting(msg.enabled)
    return
  }

  // What this tab remembers about stored files is out of date now.
  if (msg.type === 'saved') forgetFiles(msg.docId, msg.files)
  if (msg.type === 'deleted') forgetFiles(msg.docId)

  const current = useStore.getState().doc

  if (msg.type === 'file-written' && msg.docId === current.id && activeLink && activeLinkDocId === current.id) {
    if (!hasUnsavedDiskEdits()) {
      activeLink = { ...activeLink, lastModified: msg.lastModified, size: msg.size, diskUpdatedAt: msg.updatedAt }
      const fresh = await readDoc(msg.docId)
      if (fresh) {
        show({ ...fresh, viewport: useStore.getState().doc.viewport })
        setLinkState({ status: 'linked', error: null, diskModified: null, unsaved: false })
      }
    } else {
      // Another tab wrote the same file while we have unsaved edits.
      setLinkState({
        status: 'conflict',
        diskModified: msg.lastModified,
        error: 'Another tab saved this file while you have unsaved edits.',
      })
      notify(`"${activeLink.name}" was saved in another tab. Choose keep mine, load theirs, or save a copy.`)
    }
    return
  }

  if (msg.type === 'saved' && msg.docId === current.id) {
    if (msg.updatedAt === lastSavedUpdatedAt && !dirtyContent) return
    if (!dirtyContent) {
      const fresh = await readDoc(msg.docId)
      if (!fresh) return
      show({ ...fresh, viewport: useStore.getState().doc.viewport })
      setSaveStatus('saved', null)
      return
    }

    // Both tabs have edits: keep both by saving this tab's version as a copy (unlinked).
    const now = Date.now()
    const copyName = current.name.endsWith(' (copy)') ? current.name : `${current.name} (copy)`
    const copy: Doc = { ...current, id: newId(), name: copyName, createdAt: now, updatedAt: now }
    handlingRemote = true
    try {
      useStore.setState({ doc: copy })
      markCleanFrom(copy)
      resetLinkState()
      syncUrlDocId(copy.id, true)
    } finally {
      handlingRemote = false
    }
    await persist(copy)
    notify('This canvas was updated in another tab. Your edits were saved as a copy.')
    return
  }

  if (msg.type === 'deleted' && msg.docId === current.id) {
    if (dirtyContent) {
      await persist(current)
      notify('This canvas was deleted in another tab, so your open copy was restored.')
    } else {
      await openFallbackDoc()
    }
  }
}

function requestPersistentStorage() {
  try {
    void navigator.storage?.persist?.().catch(() => {})
  } catch {
    // Unsupported in some browsers/contexts.
  }
}

async function openFallbackDoc(): Promise<void> {
  const lastId = await lastOpenedId().catch(() => null)
  const ids = [...(lastId ? [lastId] : []), ...(await readMetaList()).map((m) => m.id)]
  for (const id of ids) {
    const doc = await readDoc(id).catch(() => undefined)
    if (!doc) continue
    show(doc)
    if (id !== lastId) await set(META_LAST_KEY, doc.id, kv).catch(() => {})
    syncUrlDocId(doc.id, true)
    setSaveStatus('saved', null)
    await hydrateLinkForDoc(doc.id)
    return
  }
  const fresh = emptyDoc()
  show(fresh)
  resetLinkState()
  syncUrlDocId(fresh.id, true)
  await persist(fresh)
}

function attachListeners() {
  if (!unsubscribeStore) {
    unsubscribeStore = useStore.subscribe(onStoreChange)
  }
  if (typeof BroadcastChannel !== 'undefined' && !channel) {
    channel = new BroadcastChannel(CHANNEL_NAME)
    channel.addEventListener('message', (ev: MessageEvent<SyncMessage>) => {
      void handleSyncMessage(ev.data)
    })
  }
  if (typeof window !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void flushSave()
    })
    window.addEventListener('pagehide', () => {
      void flushSave()
    })
    window.addEventListener('focus', () => {
      void checkDiskForChanges()
    })
    window.addEventListener('storage', (ev: StorageEvent) => {
      if (ev.key === DISK_AUTOSAVE_KEY) {
        applyDiskAutosaveSetting(ev.newValue !== '0')
      }
    })
    window.addEventListener('popstate', () => {
      const id = new URLSearchParams(window.location.search).get('c')
      // Back to Home: the canvas stays loaded, but what it still has is written now.
      if (!id) void flushSave()
      else if (id !== useStore.getState().doc.id) void loadDocById(id, 'none')
    })
    registerLaunchConsumer((handles) => {
      void (async () => {
        for (const h of handles) {
          await openFileHandle(h)
        }
      })()
    })
  }
  if (!unsubscribeAgent) {
    unsubscribeAgent = initAgent()
  }
}

async function loadDocById(id: string, historyMode: 'push' | 'replace' | 'none'): Promise<boolean> {
  await flushSave()
  const existing = await readDoc(id).catch((err) => {
    setSaveStatus('error', formatStorageError(err))
    return undefined
  })
  if (!existing) return false
  show(existing)
  await set(META_LAST_KEY, existing.id, kv).catch(() => {})
  if (historyMode === 'push') syncUrlDocId(existing.id, false)
  else if (historyMode === 'replace') syncUrlDocId(existing.id, true)
  setSaveStatus('saved', null)
  await hydrateLinkForDoc(existing.id)
  return true
}

/** Opens what the address bar asks for (?c= or ?url=), or the last canvas, then starts autosave. */
export function boot(): Promise<void> {
  return (booting ??= start())
}

/** The canvas opened last, or a new one when there is none. Boots first if that has not happened. */
export async function openLastCanvas(): Promise<void> {
  if (!booting) await boot()
  else {
    await booting
    await flushSave()
    await openFallbackDoc()
  }
}

async function start(): Promise<void> {
  requestPersistentStorage()
  void loadRecents()
  // Before anything is loaded: no undo history exists yet that could bring a removed file back.
  await claimTab(() => collectGarbage().catch(() => {}))
  attachListeners()

  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search)
    const remoteUrl = params.get('url')
    const docId = params.get('c')

    if (remoteUrl) {
      try {
        await openFromUrl(remoteUrl, true)
        return
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to open URL'
        notify(msg)
        setSaveStatus('error', msg)
        await openFallbackDoc()
        return
      }
    }

    if (docId) {
      const ok = await loadDocById(docId, 'none')
      if (ok) return
    }
  }

  await openFallbackDoc()
}

/** Saves first, so that leaving never has to ask. */
export async function goHome(): Promise<void> {
  await flushSave()
  // The bare app address, wherever it is hosted.
  window.location.assign(window.location.pathname)
}

export async function listDocs(): Promise<DocMeta[]> {
  return readMetaList()
}

export async function openDoc(id: string): Promise<void> {
  const ok = await loadDocById(id, 'push')
  if (!ok) {
    notify(`Canvas "${id}" was not found.`)
  }
}

export async function createDoc(doc?: Doc): Promise<void> {
  await flushSave()
  const now = Date.now()
  const next: Doc = doc
    ? { ...doc, id: doc.id || newId(), createdAt: doc.createdAt || now, updatedAt: doc.updatedAt || now }
    : emptyDoc()
  show(next)
  resetLinkState()
  syncUrlDocId(next.id, false)
  await persist(next)
}

export async function renameDoc(id: string, name: string): Promise<void> {
  const trimmed = name.trim() || 'Untitled'
  if (useStore.getState().doc.id === id) {
    change(() => ({ name: trimmed }))
    await flushSave()
    return
  }
  const existing = await readDoc(id)
  if (!existing) return
  await persist({ ...existing, name: trimmed, updatedAt: Date.now() })
}

export async function duplicateDoc(id: string): Promise<void> {
  await flushSave()
  const current = useStore.getState().doc
  const source = current.id === id ? current : await readDoc(id)
  if (!source) return
  const now = Date.now()
  const copy: Doc = {
    ...structuredClone(source),
    id: newId(),
    name: `${source.name} (copy)`,
    createdAt: now,
    updatedAt: now,
  }
  await createDoc(copy)
}

export async function deleteDoc(id: string): Promise<void> {
  if (useStore.getState().doc.id === id) {
    // No pending or running write may bring it back.
    contentSaver.cancel()
    viewSaver.cancel()
    diskSaver.cancel()
    dirtyContent = false
    dirtyDisk = false
    storedViewport = useStore.getState().doc.viewport
    updateGuard()
  }
  try {
    await Promise.all(writes)
    // `chat:` is the AI chat of this canvas (src/ai).
    await removeDoc(id, [HANDLE_PREFIX + id, `chat:${id}`])
    const list = await readMetaList()
    await writeMetaList(list.filter((m) => m.id !== id))
    const sources = await readSources()
    let changed = false
    for (const [k, v] of Object.entries(sources)) {
      if (v.docId === id) {
        delete sources[k]
        changed = true
      }
    }
    if (changed) await set(META_SOURCES_KEY, sources, kv)
    broadcast({ type: 'deleted', docId: id, tabId })
  } catch (err) {
    setSaveStatus('error', formatStorageError(err))
    return
  }
  if (useStore.getState().doc.id === id) await openFallbackDoc()
}

/**
 * Fetches an https URL (converting GitHub blob links), reuses an unedited local copy if opened
 * before, otherwise creates a new local canvas and updates the address bar to ?c=<id>.
 */
export async function openFromUrl(rawUrl: string, replaceHistory = false): Promise<void> {
  await flushSave()
  const sourceUrl = convertGithubUrl(rawUrl)
  const sources = await readSources()
  const prev = sources[sourceUrl]

  if (prev) {
    const existing = await readDoc(prev.docId).catch(() => undefined)
    if (existing && existing.updatedAt === prev.updatedAt) {
      show(existing)
      await set(META_LAST_KEY, existing.id, kv).catch(() => {})
      syncUrlDocId(existing.id, replaceHistory)
      setSaveStatus('saved', null)
      await hydrateLinkForDoc(existing.id)
      return
    }
  }

  const { doc } = await fetchDocFromUrl(sourceUrl)
  const now = Date.now()
  const localDoc: Doc = { ...doc, id: newId(), createdAt: now, updatedAt: now, viewport: fitViewport(doc.elements) }
  show(localDoc)
  resetLinkState()
  syncUrlDocId(localDoc.id, replaceHistory)
  const saved = await persist(localDoc)
  if (saved) {
    sources[sourceUrl] = { docId: localDoc.id, updatedAt: localDoc.updatedAt }
    await set(META_SOURCES_KEY, sources, kv).catch(() => {})
  }
}

/** Opens a FileSystemFileHandle, validates with parseDoc, and reuses any existing linked canvas. */
export async function openFileHandle(handle: FileHandleLike): Promise<void> {
  const perm = await queryHandlePermission(handle, 'read')
  if (perm !== 'granted') {
    const next = await requestHandlePermission(handle, 'readwrite')
    if (next !== 'granted') {
      notify(`Permission denied for "${handle.name}".`)
      return
    }
  }

  let file: File
  try {
    file = await handle.getFile()
  } catch (err) {
    notify(err instanceof Error ? err.message : `Could not read "${handle.name}".`)
    return
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  let parsed: Doc
  try {
    parsed = await parseFileBytes(bytes)
  } catch (err) {
    notify(err instanceof Error ? err.message : `Invalid file "${file.name}".`)
    return
  }
  const format = detectFormat(file.name, bytes)
  const record: FileLinkRecord = {
    handle,
    name: file.name,
    format,
    lastModified: file.lastModified,
    size: file.size,
  }
  await recordRecentFile(handle, file.name, format)

  const existingId = await findExistingDocForHandle(handle)
  if (existingId) {
    if (useStore.getState().doc.id === existingId) {
      if (hasUnsavedDiskEdits() && hasFileChangedOnDisk(file, activeLink ?? record)) {
        setLinkState({
          status: 'conflict',
          name: file.name,
          format,
          diskModified: file.lastModified,
          error: 'File changed on disk while you have unsaved edits.',
        })
        notify(`"${file.name}" changed on disk. Choose keep mine, load theirs, or save a copy.`)
        return
      }
      await reloadFromActiveHandle(file, record)
      return
    }
    const ok = await loadDocById(existingId, 'push')
    if (ok) {
      const writePerm = await queryHandlePermission(handle, 'readwrite')
      activeLink = record
      activeLinkDocId = existingId
      if (writePerm === 'granted') {
        await reloadFromActiveHandle(file, record)
      } else {
        setLinkState({ status: 'needs-permission', name: file.name, format, error: null, diskModified: null })
      }
      return
    }
  }

  await flushSave()
  const now = Date.now()
  const localDoc: Doc = { ...parsed, id: newId(), updatedAt: now, viewport: fitViewport(parsed.elements) }
  const savedRecord: FileLinkRecord = { ...record, diskUpdatedAt: localDoc.updatedAt }
  show(localDoc)
  activeLink = savedRecord
  activeLinkDocId = localDoc.id
  syncUrlDocId(localDoc.id, false)
  await persistHandleRecord(localDoc.id, savedRecord)
  await persist(localDoc)
  const writePerm = await queryHandlePermission(handle, 'readwrite')
  setLinkState({
    status: writePerm === 'granted' ? 'linked' : 'needs-permission',
    name: file.name,
    format,
    error: null,
    diskModified: null,
    unsaved: false,
  })
}

async function insertImageFile(file: File, dropCenter: { x: number; y: number }, offset: number): Promise<void> {
  const entry = await readImage(file)
  const dims = await getImageDimensions(entry)
  const maxDisplay = 800
  const scale = Math.max(dims.w, dims.h) > maxDisplay ? maxDisplay / Math.max(dims.w, dims.h) : 1
  const w = Math.max(16, Math.round(dims.w * scale))
  const h = Math.max(16, Math.round(dims.h * scale))
  beginGesture()
  try {
    const fileId = addFile(entry)
    addElements([{
      type: 'image',
      fileId,
      x: Math.round(dropCenter.x - w / 2 + offset),
      y: Math.round(dropCenter.y - h / 2 + offset),
      w,
      h,
    }])
    commitGesture()
  } catch (innerErr) {
    cancelGesture()
    throw innerErr
  }
}

/** Accepts .archboard.json, .archb and images (unlinked File fallback). */
export async function openFiles(files: File[], at?: { x: number; y: number }): Promise<void> {
  const dropCenter = at ?? { x: 0, y: 0 }
  let offset = 0
  for (const file of files) {
    try {
      if (isImageFile(file)) {
        await insertImageFile(file, dropCenter, offset)
        offset += 24
      } else {
        const bytes = new Uint8Array(await file.arrayBuffer())
        const parsed = await parseFileBytes(bytes)
        const now = Date.now()
        await createDoc({ ...parsed, id: newId(), updatedAt: now, viewport: fitViewport(parsed.elements) })
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Failed to open ${file.name}`
      notify(msg)
    }
  }
}

/**
 * Call synchronously inside a drop event handler so getAsFileSystemHandle runs before
 * DataTransfer items expire. Keeps file handles linked when supported.
 */
export async function openDataTransfer(dt: DataTransfer, at?: { x: number; y: number }): Promise<void> {
  const { handlePromises, fallbackFiles } = captureDropTransfer(dt)
  if (!handlePromises.length) {
    await openFiles(fallbackFiles, at)
    return
  }

  const dropCenter = at ?? { x: 0, y: 0 }
  let offset = 0
  let handledAny = false

  for (const promise of handlePromises) {
    const handle = await promise
    if (!handle) continue
    handledAny = true
    try {
      if (isDirHandle(handle)) {
        await attachFolder(handle, true)
      } else if (isFileHandle(handle)) {
        const file = await handle.getFile()
        if (isImageFile(file)) {
          await insertImageFile(file, dropCenter, offset)
          offset += 24
        } else {
          await openFileHandle(handle)
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to open dropped item.')
    }
  }

  if (!handledAny && fallbackFiles.length) {
    await openFiles(fallbackFiles, at)
  }
}

/** Opens a local file using the File System Access picker, falling back to <input type="file">. */
export async function openLocalFile(): Promise<void> {
  if (!supportsFileSystemAccess()) {
    pickFiles(openFiles)
    return
  }
  try {
    const handles = await pickOpenFiles()
    if (!handles || !handles.length) return
    for (const handle of handles) {
      const file = await handle.getFile()
      if (isImageFile(file)) {
        await openFiles([file])
      } else {
        await openFileHandle(handle)
      }
    }
  } catch (err) {
    if (isAbortError(err)) return
    notify(err instanceof Error ? err.message : 'Failed to open file.')
  }
}

/** mod+s: writes back in place when linked, asks where to save when unlinked, downloads on fallback. */
export async function saveCurrentFile(): Promise<void> {
  // At once, whatever happens to the file. Not awaited: the save picker needs this user gesture.
  const local = flushLocal()
  const doc = useStore.getState().doc
  if (!supportsFileSystemAccess()) {
    await saveDocAsDownload(doc, activeLink?.format ?? 'json')
    setLinkState({ status: 'unlinked', error: null })
    notify('Direct file saving is unavailable in this browser; downloaded a copy instead.')
    return
  }

  if (!activeLink || activeLinkDocId !== doc.id) {
    await saveCurrentFileAs()
    return
  }

  const status = useLinkStore.getState().status
  if (status === 'needs-permission') {
    const ok = await reconnectFile()
    if (!ok) return
  } else if (status === 'conflict') {
    notify(`"${activeLink.name}" has a disk conflict. Choose keep mine, load theirs, or save a copy.`)
    return
  }

  await local
  await writeLinkedFile(useStore.getState().doc)
}

/** mod+shift+s: picks a destination path and format (.archboard.json or .archb) and links the canvas. */
export async function saveCurrentFileAs(preferredFormat?: FileFormat): Promise<void> {
  const doc = useStore.getState().doc
  const formatChoice = preferredFormat ?? activeLink?.format ?? 'json'
  if (!supportsFileSystemAccess()) {
    await saveDocAsDownload(doc, formatChoice)
    setLinkState({ status: 'unlinked', error: null })
    notify('Direct file saving is unavailable in this browser; downloaded a copy instead.')
    return
  }

  try {
    const handle = await pickSaveFile(doc.name, formatChoice)
    if (!handle) return
    const format = formatFromFilename(handle.name)
    await flushLocal()
    setLinkState({ status: 'saving', name: handle.name, format, error: null })
    const meta = await withFileLock(`file:${doc.id}`, async () => {
      const bytes = await serializeDocForFormat(doc, format)
      return writeHandleAtomic(handle, bytes)
    })
    const record: FileLinkRecord = {
      handle,
      name: handle.name,
      format,
      lastModified: meta.lastModified,
      size: meta.size,
      diskUpdatedAt: doc.updatedAt,
    }
    activeLink = record
    activeLinkDocId = doc.id
    trackedDocId = doc.id
    trackedElements = doc.elements
    trackedFiles = doc.files
    trackedName = doc.name
    dirtyDisk = false
    onDisk = contentOf(doc)
    await persistHandleRecord(doc.id, record)
    await recordRecentFile(handle, handle.name, format)
    setLinkState({ status: 'linked', name: handle.name, format, error: null, diskModified: null, unsaved: false })
    broadcast({
      type: 'file-written',
      docId: doc.id,
      lastModified: meta.lastModified,
      size: meta.size,
      updatedAt: doc.updatedAt,
      tabId,
    })
  } catch (err) {
    if (isAbortError(err)) {
      setLinkState({ status: activeLink ? 'linked' : 'unlinked' })
      return
    }
    const msg = err instanceof Error ? err.message : 'Failed to save file.'
    setLinkState({ status: 'error', error: msg })
    notify(msg)
  }
}

/** Requests write permission from a user gesture when a linked handle's permission has lapsed. */
export async function reconnectFile(): Promise<boolean> {
  const link = activeLink
  if (!link) return false
  const perm = await requestHandlePermission(link.handle, 'readwrite')
  if (perm !== 'granted') {
    setLinkState({ status: 'needs-permission', error: 'Permission was not granted.' })
    return false
  }
  try {
    const file = await link.handle.getFile()
    if (hasFileChangedOnDisk(file, link)) {
      if (!hasUnsavedDiskEdits()) {
        await reloadFromActiveHandle(file, link, `Reconnected and reloaded "${link.name}".`)
        return true
      }
      setLinkState({
        status: 'conflict',
        diskModified: file.lastModified,
        error: 'File changed on disk while disconnected.',
      })
      notify(`"${link.name}" changed on disk while disconnected. Choose how to resolve the conflict.`)
      return false
    }
  } catch {
    setLinkState({ status: 'error', error: `Could not access "${link.name}".` })
    return false
  }
  setLinkState({ status: 'linked', error: null, diskModified: null })
  if (hasUnsavedDiskEdits()) {
    await writeLinkedFile(useStore.getState().doc)
  }
  return true
}

/** Resolves a disk conflict: overwrite disk ('keep'), reload disk ('load'), or save edits elsewhere ('copy'). */
export async function resolveConflict(choice: ConflictResolution): Promise<void> {
  const link = activeLink
  if (!link) return

  if (choice === 'keep') {
    const perm = await requestHandlePermission(link.handle, 'readwrite')
    if (perm !== 'granted') {
      setLinkState({ status: 'needs-permission', error: 'Write permission required to overwrite the file.' })
      return
    }
    await writeLinkedFile(useStore.getState().doc, { force: true })
    return
  }

  if (choice === 'load') {
    const perm = await requestHandlePermission(link.handle, 'readwrite')
    if (perm === 'denied') {
      setLinkState({ status: 'needs-permission', error: 'Permission required to read the file.' })
      return
    }
    try {
      const file = await link.handle.getFile()
      await reloadFromActiveHandle(file, link, `Loaded "${link.name}" from disk.`)
    } catch (err) {
      setLinkState({ status: 'error', error: err instanceof Error ? err.message : 'Failed to load file.' })
    }
    return
  }

  // 'copy': preserve local edits on a new unlinked canvas and prompt Save As.
  const current = useStore.getState().doc
  const now = Date.now()
  const copy: Doc = {
    ...structuredClone(current),
    id: newId(),
    name: current.name.endsWith(' (copy)') ? current.name : `${current.name} (copy)`,
    createdAt: now,
    updatedAt: now,
  }
  await createDoc(copy)
  await saveCurrentFileAs(link.format)
}

async function attachFolder(dir: DirHandleLike, requestPerm: boolean): Promise<void> {
  let perm = await queryHandlePermission(dir, 'readwrite')
  if (perm !== 'granted' && requestPerm) {
    perm = await requestHandlePermission(dir, 'readwrite')
  }
  activeFolder = dir
  if (perm !== 'granted') {
    useFolderStore.setState({ name: dir.name, files: [], truncated: false, needsPermission: true, error: null })
    return
  }
  try {
    const { files, truncated } = await scanFolder(dir)
    useFolderStore.setState({ name: dir.name, files, truncated, needsPermission: false, error: null })
    await recordRecentFolder(dir)
  } catch (err) {
    useFolderStore.setState({
      name: dir.name,
      files: [],
      truncated: false,
      needsPermission: false,
      error: err instanceof Error ? err.message : 'Failed to read folder.',
    })
  }
}

export async function openFolder(): Promise<void> {
  if (!supportsDirectoryPicker()) {
    notify('Folder access is not supported in this browser.')
    return
  }
  try {
    const dir = await pickDirectory()
    if (!dir) return
    await attachFolder(dir, true)
  } catch (err) {
    if (isAbortError(err)) return
    notify(err instanceof Error ? err.message : 'Failed to open folder.')
  }
}

export async function openFolderFile(entry: FolderFileEntry): Promise<void> {
  await openFileHandle(entry.handle)
}

export async function createFileInFolder(name = 'Untitled', format: FileFormat = 'json'): Promise<void> {
  const dir = activeFolder
  if (!dir) {
    notify('Open a folder first.')
    return
  }
  const perm = await requestHandlePermission(dir, 'readwrite')
  if (perm !== 'granted') {
    useFolderStore.setState({ ...useFolderStore.getState(), needsPermission: true })
    notify('Write permission is required to create files in this folder.')
    return
  }
  const fileName = filenameForFormat(name, format)
  try {
    const handle = await dir.getFileHandle(fileName, { create: true })
    const doc = emptyDoc(name.trim() || 'Untitled')
    const bytes = await serializeDocForFormat(doc, format)
    const meta = await writeHandleAtomic(handle, bytes)
    const record: FileLinkRecord = {
      handle,
      name: fileName,
      format,
      lastModified: meta.lastModified,
      size: meta.size,
      diskUpdatedAt: doc.updatedAt,
    }
    await flushSave()
    show(doc)
    activeLink = record
    activeLinkDocId = doc.id
    syncUrlDocId(doc.id, false)
    await persistHandleRecord(doc.id, record)
    await persist(doc)
    await recordRecentFile(handle, fileName, format)
    setLinkState({ status: 'linked', name: fileName, format, error: null, diskModified: null, unsaved: false })
    const { files, truncated } = await scanFolder(dir)
    useFolderStore.setState({ name: dir.name, files, truncated, needsPermission: false, error: null })
  } catch (err) {
    notify(err instanceof Error ? err.message : `Failed to create "${fileName}".`)
  }
}

export async function openRecentFile(entry: RecentFileEntry): Promise<void> {
  await openFileHandle(entry.handle)
}

export async function openRecentFolder(entry: RecentFolderEntry): Promise<void> {
  await attachFolder(entry.handle, true)
}

export function hasOpenFolder(): boolean {
  return activeFolder !== null
}
