import { beforeEach, expect, test } from 'vitest'
import { addElements, byId, insertAt } from '../core/commands'
import { emptyDoc, loadDoc, useStore } from '../core/store'
import { parseFileText, serializeJson } from '../io/format'
import { fit, labelOf, minOf } from './box'

beforeEach(() => {
  loadDoc(emptyDoc())
  useStore.setState((s) => ({ style: { ...s.style, fill: 'red', stroke: 'blue', align: 'right', fontSize: 30, radius: 20 } }))
})

const look = { fill: 'var(--color-note-yellow)', stroke: 'auto', align: 'left', fontSize: 14, radius: 2 }

test('a new note ignores the remembered style but not an explicit one', () => {
  const [a, b] = addElements([{ type: 'note' }, { type: 'note', style: { fill: 'green', fontSize: 20 } }])
  const [c] = insertAt([{ type: 'note' }], { x: 0, y: 0 })
  expect(byId(a)).toMatchObject({ w: 180, h: 140, text: '', style: look })
  expect(byId(b)!.style).toMatchObject({ ...look, fill: 'green', fontSize: 20 })
  expect(byId(c)!.style).toMatchObject(look)
  expect(useStore.getState().style.fill).toBe('red')
})

test('a note pads its text from the top left and grows to hold it', () => {
  const [id] = addElements([{ type: 'note', x: 10, y: 20, text: 'a\n'.repeat(19) + 'a' }])
  const e = byId(id)!, l = labelOf(e)!
  expect(l).toMatchObject({ x: 22, y: 32, maxWidth: 156, align: 'left' })
  expect(minOf(e).h).toBe(l.h + 24)
  expect(fit(e).h).toBe(l.h + 24)
  // An empty note still has room for the caret's line.
  expect(minOf({ ...e, type: 'note', text: '' }).h).toBeGreaterThan(24)
})

test('a note survives the file format, and one without a style is still a note', () => {
  const [id] = addElements([{ type: 'note', text: 'why?' }])
  const doc = useStore.getState().doc
  expect((parseFileText(serializeJson(doc))).elements[0]).toEqual(byId(id))
  const bare = parseFileText(JSON.stringify({ ...doc, elements: [{ type: 'note', text: 'bare' }] }))
  expect(bare.elements[0]).toMatchObject({ type: 'note', text: 'bare', style: look })
})
