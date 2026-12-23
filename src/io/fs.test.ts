import { beforeEach, describe, expect, test, vi } from 'vitest'
import { emptyDoc, loadDoc, useStore } from '../core/store'
import { addElements } from '../core/commands'
import type { Doc } from '../core/types'
import {
  captureDropTransfer,
  detectFormat,
  filenameForFormat,
  hasFileChangedOnDisk,
  isSameHandle,
  queryHandlePermission,
  requestHandlePermission,
  scanFolder,
  serializeDocForFormat,
  supportsFileSystemAccess,
  writeHandleAtomic,
  type DirHandleLike,
  type FileHandleLike,
  type HandleBaseLike,
  type PermissionStateLike,
} from './fs'
import { db as memDb } from './idb.fake'

vi.mock('idb-keyval', () => import('./idb.fake'))

function createFakeFileHandle(
  id: string,
  name: string,
  initial: Uint8Array | string,
  opts: { perm?: PermissionStateLike; lastModified?: number } = {},
) {
  let content: Uint8Array = typeof initial === 'string' ? new TextEncoder().encode(initial) : new Uint8Array(initial)
  let lastModified = opts.lastModified ?? 1000
  let perm: PermissionStateLike = opts.perm ?? 'granted'
  let writeCount = 0
  let requestCalls = 0

  const handle: FileHandleLike = {
    kind: 'file',
    name,
    isSameEntry: async (other) => (other as { __id?: string }).__id === id,
    queryPermission: async () => perm,
    requestPermission: async () => {
      requestCalls++
      if (perm === 'prompt') perm = 'granted'
      return perm
    },
    getFile: async () => new File([content.slice()], name, { lastModified }),
    createWritable: async () => {
      let next: Uint8Array | null = null
      return {
        write: async (data) => {
          if (typeof data === 'string') next = new TextEncoder().encode(data)
          else if (data instanceof Blob) next = new Uint8Array(await data.arrayBuffer())
          else next = new Uint8Array(data)
        },
        close: async () => {
          if (next) {
            content = next
            lastModified += 1000
            writeCount++
          }
        },
        abort: async () => { next = null },
      }
    },
  }
  ;(handle as unknown as { __id: string }).__id = id

  return {
    handle,
    getText: () => new TextDecoder().decode(content),
    getBytes: () => content,
    getWriteCount: () => writeCount,
    getRequestCalls: () => requestCalls,
    setPerm: (p: PermissionStateLike) => { perm = p },
    modifyExternally: (next: string) => {
      content = new TextEncoder().encode(next)
      lastModified += 5000
    },
  }
}

function createFakeDir(name: string, tree: Record<string, HandleBaseLike>): DirHandleLike {
  return {
    kind: 'directory',
    name,
    isSameEntry: async (other) => other.name === name,
    entries: async function* () {
      for (const [k, v] of Object.entries(tree)) yield [k, v]
    },
    getFileHandle: async () => { throw new Error('not needed') },
  }
}

beforeEach(() => {
  memDb.clear()
  loadDoc(emptyDoc('Initial'))
})

describe('fs helpers', () => {
  test('detects format by content magic before extension', async () => {
    const doc = emptyDoc('Binary')
    const binBytes = await serializeDocForFormat(doc, 'binary')
    expect(detectFormat('wrong.archboard.json', binBytes)).toBe('binary')
    const jsonBytes = await serializeDocForFormat(doc, 'json')
    expect(detectFormat('wrong.archb', jsonBytes)).toBe('json')
    expect(detectFormat('new.archb', new Uint8Array())).toBe('binary')
    expect(filenameForFormat('My Diagram.archboard.json', 'binary')).toBe('My Diagram.archb')
  })

  test('writes in place and detects external changes via lastModified/size', async () => {
    const fake = createFakeFileHandle('f1', 'design.archboard.json', '{}')
    const bytes = new TextEncoder().encode('{"hello":"world"}')
    const meta = await writeHandleAtomic(fake.handle, bytes)
    expect(fake.getWriteCount()).toBe(1)
    expect(fake.getText()).toBe('{"hello":"world"}')

    const cleanFile = await fake.handle.getFile()
    expect(hasFileChangedOnDisk(cleanFile, meta)).toBe(false)

    fake.modifyExternally('{"hello":"agent"}')
    const dirtyFile = await fake.handle.getFile()
    expect(hasFileChangedOnDisk(dirtyFile, meta)).toBe(true)
  })

  test('handles permission query, lapse, and request', async () => {
    const fake = createFakeFileHandle('f2', 'a.archb', '', { perm: 'prompt' })
    expect(await queryHandlePermission(fake.handle, 'readwrite')).toBe('prompt')
    expect(await requestHandlePermission(fake.handle, 'readwrite')).toBe('granted')
    expect(fake.getRequestCalls()).toBe(1)
    expect(await queryHandlePermission(fake.handle, 'readwrite')).toBe('granted')
  })

  test('scans folders recursively skipping dot dirs, node_modules, and respecting limit', async () => {
    const f1 = createFakeFileHandle('1', 'root.archboard.json', '{}').handle
    const f2 = createFakeFileHandle('2', 'nested.archb', '').handle
    const fSkip = createFakeFileHandle('3', 'ignored.archboard.json', '{}').handle
    const fOther = createFakeFileHandle('4', 'readme.md', '').handle

    const root = createFakeDir('workspace', {
      'root.archboard.json': f1,
      'readme.md': fOther,
      '.git': createFakeDir('.git', { 'ignored.archboard.json': fSkip }),
      node_modules: createFakeDir('node_modules', { 'ignored.archboard.json': fSkip }),
      docs: createFakeDir('docs', { 'nested.archb': f2 }),
    })

    const res = await scanFolder(root)
    expect(res.files.map((f) => f.path)).toEqual(['docs/nested.archb', 'root.archboard.json'])
    expect(res.truncated).toBe(false)

    const limited = await scanFolder(root, { maxFiles: 1 })
    expect(limited.files.length).toBe(1)
    expect(limited.truncated).toBe(true)
  })

  test('isSameHandle compares handles and survives errors', async () => {
    const a1 = createFakeFileHandle('same', 'a.archb', '').handle
    const a2 = createFakeFileHandle('same', 'a.archb', '').handle
    const b = createFakeFileHandle('diff', 'b.archb', '').handle
    expect(await isSameHandle(a1, a2)).toBe(true)
    expect(await isSameHandle(a1, b)).toBe(false)
    const broken: HandleBaseLike = {
      kind: 'file',
      name: 'x',
      isSameEntry: async () => { throw new Error('boom') },
    }
    expect(await isSameHandle(broken, a1)).toBe(false)
  })

  test('captureDropTransfer invokes getAsFileSystemHandle synchronously', async () => {
    const fake = createFakeFileHandle('drop1', 'drop.archb', '')
    let syncCalled = false
    const dt = {
      items: [{
        kind: 'file',
        getAsFileSystemHandle: () => {
          syncCalled = true
          return Promise.resolve(fake.handle)
        },
      }],
      files: [],
    } as unknown as DataTransfer

    const captured = captureDropTransfer(dt)
    expect(syncCalled).toBe(true)
    expect(captured.handlePromises).toHaveLength(1)
    expect(await captured.handlePromises[0]).toBe(fake.handle)
  })
})

describe('storage file-link flows', () => {
  test('save in place, duplicate reuse via isSameEntry, conflict detection, and permission lapse', async () => {
    const origWindow = globalThis.window
    const showSaveFilePicker = vi.fn()
    const mockWindow = {
      location: { href: 'https://example.test/' },
      history: {
        replaceState: vi.fn(),
        pushState: vi.fn(),
      },
      dispatchEvent: vi.fn(),
      showOpenFilePicker: vi.fn(),
      showSaveFilePicker,
    } as unknown as Window & typeof globalThis
    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true })

    try {
      const storage = await import('./storage')
      expect(supportsFileSystemAccess()).toBe(true)

      const initialDoc: Doc = { ...emptyDoc('Disk Doc'), id: 'orig-id' }
      const fake = createFakeFileHandle('disk-1', 'disk.archboard.json', JSON.stringify(initialDoc))

      await storage.openFileHandle(fake.handle)
      const firstId = useStore.getState().doc.id
      expect(storage.useFileLink).toBeTypeOf('function')

      // Re-opening same handle reuses the canvas id.
      await storage.openFileHandle(fake.handle)
      expect(useStore.getState().doc.id).toBe(firstId)

      // Modify in memory and save in place without triggering save picker.
      addElements([{ type: 'rect', text: 'In Place' }])
      await storage.saveCurrentFile()
      expect(showSaveFilePicker).not.toHaveBeenCalled()
      expect(fake.getWriteCount()).toBe(1)
      expect(fake.getText()).toContain('In Place')

      // External edit while clean reloads automatically on focus check.
      const externalDoc: Doc = { ...useStore.getState().doc, name: 'Edited By Agent' }
      fake.modifyExternally(JSON.stringify(externalDoc))
      await storage.checkDiskForChanges()
      expect(useStore.getState().doc.name).toBe('Edited By Agent')

      // External edit while dirty raises conflict and refuses to overwrite disk.
      addElements([{ type: 'rect', text: 'Local Unsaved' }])
      const agentDoc: Doc = { ...externalDoc, name: 'Agent Conflict' }
      fake.modifyExternally(JSON.stringify(agentDoc))
      const writesBeforeConflict = fake.getWriteCount()
      await storage.saveCurrentFile()
      expect(fake.getWriteCount()).toBe(writesBeforeConflict)
      expect(fake.getText()).toContain('Agent Conflict')

      // Keep mine overwrites disk with local edits.
      await storage.resolveConflict('keep')
      expect(fake.getText()).toContain('Local Unsaved')

      // Permission lapse -> needs-permission -> reconnect restores write.
      fake.setPerm('prompt')
      await storage.checkDiskForChanges()
      expect(await storage.reconnectFile()).toBe(true)
      expect(fake.getRequestCalls()).toBeGreaterThanOrEqual(1)
    } finally {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true })
    }
  })

  test('fallback when File System Access API is absent reports unsupported and triggers download', async () => {
    const origWindow = globalThis.window
    const origDoc = globalThis.document
    const clicked: string[] = []
    const origCreateObjectURL = URL.createObjectURL
    const origRevokeObjectURL = URL.revokeObjectURL
    URL.createObjectURL = () => 'blob:mock'
    URL.revokeObjectURL = () => {}

    const mockWindow = {
      location: { href: 'https://example.test/' },
      history: { replaceState: vi.fn(), pushState: vi.fn() },
      dispatchEvent: vi.fn(),
    } as unknown as Window & typeof globalThis
    const mockDoc = {
      createElement: () => ({
        href: '',
        download: '',
        style: {},
        click() { clicked.push(this.download) },
        remove() {},
      }),
      body: { appendChild() {} },
    } as unknown as Document

    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true })
    Object.defineProperty(globalThis, 'document', { value: mockDoc, configurable: true })
    try {
      expect(supportsFileSystemAccess()).toBe(false)
      const storage = await import('./storage')
      loadDoc(emptyDoc('Fallback'))
      await storage.saveCurrentFile()
      expect(clicked.length).toBe(1)
      expect(clicked[0]).toBe('Fallback.archboard.json')
    } finally {
      URL.createObjectURL = origCreateObjectURL
      URL.revokeObjectURL = origRevokeObjectURL
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true })
      Object.defineProperty(globalThis, 'document', { value: origDoc, configurable: true })
    }
  })

  test('disk autosave toggle, refresh conflict safety, re-enable flush, and viewport-only skip', async () => {
    const ls = new Map<string, string>()
    const origWindow = globalThis.window
    const mockWindow = {
      location: { href: 'https://example.test/' },
      history: { replaceState: vi.fn(), pushState: vi.fn() },
      dispatchEvent: vi.fn(),
      addEventListener: vi.fn(),
      localStorage: {
        getItem: (k: string) => ls.get(k) ?? null,
        setItem: (k: string, v: string) => { ls.set(k, v) },
        removeItem: (k: string) => { ls.delete(k) },
      },
      showOpenFilePicker: vi.fn(),
      showSaveFilePicker: vi.fn(),
    } as unknown as Window & typeof globalThis
    const origDoc = globalThis.document
    const mockDoc = {
      addEventListener: vi.fn(),
      documentElement: { dataset: { theme: 'light' } },
    } as unknown as Document
    Object.defineProperty(globalThis, 'window', { value: mockWindow, configurable: true })
    Object.defineProperty(globalThis, 'document', { value: mockDoc, configurable: true })

    try {
      vi.resetModules()
      const freshStore = await import('../core/store')
      const freshCmds = await import('../core/commands')
      const storage = await import('./storage')
      const io = await import('./index')
      await storage.boot()

      const toggleAction = io.ioActions.find((a) => a.id === 'file.toggleDiskAutosave')!
      expect(storage.isDiskAutosaveEnabled()).toBe(true)
      expect(toggleAction.label).toBe('Turn off autosave to disk')

      const fake = createFakeFileHandle('auto-1', 'git.archboard.json', JSON.stringify({ ...freshStore.emptyDoc('Git Doc'), id: 'g1' }))
      await storage.openFileHandle(fake.handle)
      const docId = freshStore.useStore.getState().doc.id
      const writesAtOpen = fake.getWriteCount()

      // Moving the viewport alone with disk autosave ON must NEVER write to disk.
      freshStore.setViewport({ x: 250, y: -120, zoom: 2 })
      await new Promise((r) => setTimeout(r, 1200))
      expect(fake.getWriteCount()).toBe(writesAtOpen)

      // Turn autosave off: persisted in localStorage, dynamic action label flips.
      storage.setDiskAutosave(false)
      expect(ls.get('archboard-disk-autosave')).toBe('0')
      expect(toggleAction.label).toBe('Turn on autosave to disk')

      // Content edit while off does NOT write to disk, marks doc unsaved, and IDB still saves.
      freshCmds.addElements([{ type: 'rect', text: 'Manual Only' }])
      await storage.flushSave()
      await new Promise((r) => setTimeout(r, 1200))
      expect(fake.getWriteCount()).toBe(writesAtOpen)

      // Simulate refresh by re-opening the same doc from IDB with persisted handle record.
      await storage.openDoc(docId)
      const rec = memDb.get(`handle:${docId}`) as { diskUpdatedAt?: number }
      expect(rec.diskUpdatedAt).not.toBe(freshStore.useStore.getState().doc.updatedAt)

      // External disk edit after refresh must NOT silently overwrite unsaved edits -> conflict!
      const externalDoc: Doc = { ...freshStore.emptyDoc('External After Refresh'), id: 'ext' }
      fake.modifyExternally(JSON.stringify(externalDoc))
      await storage.checkDiskForChanges()
      expect(freshStore.useStore.getState().doc.elements.some((e) => e.type === 'rect' && e.text === 'Manual Only')).toBe(true)

      // Turning autosave back on with a conflict must NOT overwrite the external file.
      storage.setDiskAutosave(true)
      await new Promise((r) => setTimeout(r, 100))
      expect(fake.getWriteCount()).toBe(writesAtOpen)
      expect(fake.getText()).toContain('External After Refresh')

      // Resolve by keeping local edits, then verify clean save + re-enable flush without conflict.
      await storage.resolveConflict('keep')
      expect(fake.getText()).toContain('Manual Only')
      const afterKeepWrites = fake.getWriteCount()

      storage.setDiskAutosave(false)
      freshCmds.addElements([{ type: 'rect', text: 'Pending On Reenable' }])
      expect(fake.getWriteCount()).toBe(afterKeepWrites)
      storage.setDiskAutosave(true)
      await new Promise((r) => setTimeout(r, 200))
      expect(fake.getWriteCount()).toBe(afterKeepWrites + 1)
      expect(fake.getText()).toContain('Pending On Reenable')
      expect(ls.has('archboard-disk-autosave')).toBe(false)
    } finally {
      Object.defineProperty(globalThis, 'window', { value: origWindow, configurable: true })
      Object.defineProperty(globalThis, 'document', { value: origDoc, configurable: true })
    }
  })
})
