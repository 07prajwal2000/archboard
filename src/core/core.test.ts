import { beforeEach, expect, test } from 'vitest'
import { addElements, byId, connect, deleteElements, elements, insertAt, reorder, updateElements } from './commands'
import { beginGesture, cancelGesture, commitGesture, emptyDoc, loadDoc, redo, undo, useStore } from './store'
import type { LineElement } from './types'

beforeEach(() => loadDoc(emptyDoc()))

test('a gesture is one undo step, and cancel restores the start', () => {
  const [id] = addElements([{ type: 'rect' }])
  beginGesture()
  updateElements({ [id]: { x: 10 } })
  updateElements({ [id]: { x: 20 } })
  commitGesture()
  undo()
  expect(byId(id)!.x).toBe(0)
  redo()
  expect(byId(id)!.x).toBe(20)
  beginGesture()
  updateElements({ [id]: { x: 99 } })
  cancelGesture()
  expect(byId(id)!.x).toBe(20)
  expect(useStore.getState().past).toHaveLength(2)
})

test('deleting an element unbinds its arrows', () => {
  const [a, b] = addElements([{ type: 'node' }, { type: 'node', x: 400 }])
  const arrow = connect(a, b)
  deleteElements([a])
  const left = byId(arrow) as LineElement
  expect(left.start).toBeNull()
  expect(left.end!.elementId).toBe(b)
})

test('inserting a template twice remaps ids and bindings', () => {
  const items = [
    { type: 'node' as const, id: 'a' },
    { type: 'node' as const, id: 'b', x: 300 },
    { type: 'arrow' as const, start: { elementId: 'a', anchor: [0.5, 0.5] as [number, number] }, end: { elementId: 'b', anchor: [0.5, 0.5] as [number, number] } },
  ]
  insertAt(items, { x: 0, y: 0 })
  const second = insertAt(items, { x: 0, y: 500 })
  expect(new Set(elements().map((e) => e.id)).size).toBe(6)
  expect((byId(second[2]) as LineElement).start!.elementId).toBe(second[0])
})

test('forward moves one step', () => {
  const ids = addElements([{ type: 'rect' }, { type: 'rect' }, { type: 'rect' }])
  reorder([ids[0]], 'forward')
  expect(elements().map((e) => e.id)).toEqual([ids[1], ids[0], ids[2]])
})
