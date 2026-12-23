import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Doc } from '../core/types'
import { control, db, log } from './idb.fake'

vi.mock('idb-keyval', () => import('./idb.fake'))

const unload = new Set<unknown>()

/** A fresh tab: new store, new storage module, same database. */
async function openTab() {
  vi.resetModules()
  const [store, commands, storage, records] = await Promise.all([
    import('../core/store'), import('../core/commands'), import('./storage'), import('./records'),
  ])
  await storage.boot()
  await vi.advanceTimersByTimeAsync(1000)
  log.length = 0
  const doc = () => store.useStore.getState().doc
  return { ...store, ...commands, ...storage, ...records, doc }
}

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const writes = (prefix: string) => log.filter((k) => k.startsWith(prefix)).length
const png = { name: 'a.png', mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }

beforeEach(() => {
  db.clear()
  log.length = 0
  unload.clear()
  control.crash = false
  vi.useFakeTimers()
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.stubGlobal('window', {
    location: { href: 'https://example.test/', search: '' },
    history: { replaceState() {}, pushState() {} },
    dispatchEvent() {},
    addEventListener: (type: string, fn: unknown) => { if (type === 'beforeunload') unload.add(fn) },
    removeEventListener: (type: string, fn: unknown) => { if (type === 'beforeunload') unload.delete(fn) },
  })
  vi.stubGlobal('document', { addEventListener() {}, documentElement: { dataset: {} } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('autosave', () => {
  test('writes 2 s after the last change, and at most 15 s after the first unsaved one', async () => {
    const tab = await openTab()
    tab.addElements([{ type: 'rect' }])
    await wait(1900)
    expect(writes('doc:')).toBe(0)
    await wait(200)
    expect(writes('doc:')).toBe(1)

    log.length = 0
    for (let i = 0; i < 20; i++) {
      tab.addElements([{ type: 'rect' }])
      await wait(1000)
      if (i === 13) expect(writes('doc:')).toBe(0)
    }
    expect(writes('doc:')).toBe(1)
  })

  test('never writes during a gesture', async () => {
    const tab = await openTab()
    tab.beginGesture()
    tab.addElements([{ type: 'rect' }])
    await wait(30_000)
    expect(writes('doc:')).toBe(0)
    tab.commitGesture()
    await wait(10)
    expect(writes('doc:')).toBe(1)
  })

  test('writes each file once, and a pan writes only the viewport', async () => {
    const tab = await openTab()
    const fileId = tab.addFile(png)
    tab.addElements([{ type: 'image', fileId }])
    await wait(2100)
    expect(writes('file:')).toBe(1)

    tab.addElements([{ type: 'rect' }])
    await wait(2100)
    tab.undo()
    tab.redo()
    tab.addElements([{ type: 'rect' }])
    await wait(2100)
    expect(writes('file:')).toBe(1)

    log.length = 0
    tab.setViewport({ x: 5, y: 6, zoom: 2 })
    await wait(2100)
    expect(log).toEqual([`view:${tab.doc().id}`])
    expect(unload.size).toBe(0)

    const next = await openTab()
    await next.openDoc(tab.doc().id)
    expect(next.doc().files[fileId]).toEqual(png)
    expect(next.doc().viewport).toEqual({ x: 5, y: 6, zoom: 2 })
  })

  test('an edit that is undone before the save writes nothing', async () => {
    const tab = await openTab()
    tab.addElements([{ type: 'rect' }])
    tab.undo()
    await wait(3000)
    expect(writes('doc:')).toBe(0)
  })

  test('asks before closing only while content is unsaved', async () => {
    const tab = await openTab()
    expect(unload.size).toBe(0)
    tab.addElements([{ type: 'rect' }])
    expect(unload.size).toBe(1)
    await wait(3000)
    expect(unload.size).toBe(0)
  })

  test('converts an old single-record canvas in one step, surviving a crash', async () => {
    const first = await openTab()
    const old: Doc = { ...first.emptyDoc('Old'), id: 'old', files: { f1: png } }
    db.set('doc:old', old)

    const tab = await openTab()
    await tab.openDoc('old')
    expect(tab.doc().files).toEqual({ f1: png })
    control.crash = true
    tab.addElements([{ type: 'rect' }])
    await tab.flushSave()
    expect(db.get('doc:old')).toBe(old)
    expect([...db.keys()].filter((k) => k.startsWith('file:'))).toEqual([])

    control.crash = false
    await tab.flushSave()
    expect(db.get('doc:old')).toMatchObject({ files: {}, fileIds: ['f1'] })

    const next = await openTab()
    await next.openDoc('old')
    expect(next.doc().files).toEqual({ f1: png })
    expect(next.doc().elements).toHaveLength(1)

    // A tab on the previous build writes the record back with a file of its own inside.
    db.set('doc:old', { ...(db.get('doc:old') as object), files: { f2: png } })
    const last = await openTab()
    await last.openDoc('old')
    expect(last.doc().files).toEqual({ f1: png, f2: png })
  })

  test('cleanup drops only unreferenced files; delete and duplicate keep canvases whole', async () => {
    const tab = await openTab()
    const fileId = tab.addFile(png)
    await tab.flushSave()
    const id = tab.doc().id
    await tab.duplicateDoc(id)
    const copy = tab.doc().id

    db.set(`file:${id}\norphan`, png)
    await tab.collectGarbage()
    expect([...db.keys()].filter((k) => k.startsWith('file:')).sort()).toEqual([`file:${copy}\n${fileId}`, `file:${id}\n${fileId}`].sort())

    await tab.deleteDoc(id)
    expect([...db.keys()].filter((k) => k.includes(id))).toEqual([])
    expect(tab.doc().files[fileId]).toEqual(png)
  })
})
