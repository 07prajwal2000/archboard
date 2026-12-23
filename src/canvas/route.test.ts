import { beforeEach, expect, test } from 'vitest'
import { addElements, byId, connect, elements, updateElements } from '../core/commands'
import { emptyDoc, loadDoc } from '../core/store'
import type { Box, Element, LineElement, Point } from '../core/types'
import { layoutLines, lineLabel, type Routes } from './route'

beforeEach(() => loadDoc(emptyDoc()))

const rect = (x: number, y: number, w = 100, h = 60) => addElements([{ type: 'rect', x, y, w, h, style: { radius: 0 } }])[0]
const pts = (id: string, routes: Routes = layoutLines(elements())) => routes.get(id)!.pts
const crosses = (p: Point[], b: Box, by = 0) => p.slice(1).some((q, i) =>
  Math.max(p[i][0], q[0]) > b.x - by && Math.min(p[i][0], q[0]) < b.x + b.w + by
  && Math.max(p[i][1], q[1]) > b.y - by && Math.min(p[i][1], q[1]) < b.y + b.h + by)
const same = (p: Routes, q: Routes) => {
  for (const [id, r] of p) expect([id, r.pts, r.mid]).toEqual([id, q.get(id)!.pts, q.get(id)!.mid])
}
/** Same elements laid out with nothing remembered from before. */
const fresh = (els: Element[]) => {
  layoutLines([])
  return layoutLines([...els])
}

test('an elbow goes around what is between its ends and keeps a distance', () => {
  const a = rect(0, 0), b = rect(500, 0), arrow = connect(a, b)
  expect(pts(arrow)).toHaveLength(2)
  const wall = rect(250, -50, 100, 160)
  expect(crosses(pts(arrow), byId(wall)!, 8)).toBe(false)
  expect(pts(arrow).length).toBeLessThanOrEqual(6)
  updateElements({ [wall]: { y: 400 } })
  expect(pts(arrow)).toHaveLength(2)
})

test('frames, elements holding an end, and hopeless cases leave the plain route', () => {
  const a = rect(0, 0), b = rect(500, 0), arrow = connect(a, b)
  addElements([{ type: 'frame', x: 200, y: -100, w: 150, h: 300 }])
  rect(-50, -50, 200, 160)
  expect(pts(arrow)).toHaveLength(2)
  // The end is walled in on all sides.
  for (const [x, y, w, h] of [[440, -80, 20, 220], [640, -80, 20, 220], [440, -80, 220, 20], [440, 120, 220, 20]]) rect(x, y, w, h)
  expect(pts(arrow)).toHaveLength(2)
})

test('arrows from one side spread out, do not share a lane and do not cross each other', () => {
  const a = rect(0, 200), ids = [0, 200, 400].map((y) => connect(a, rect(400, y)))
  const paths = ids.map((id) => pts(id))
  const starts = paths.map((p) => p[0][1])
  expect(starts[0]).toBeLessThan(starts[1])
  expect(starts[1]).toBeLessThan(starts[2])
  expect(paths[1]).toHaveLength(2)

  loadDoc(emptyDoc())
  const [p, q] = [rect(0, 0), rect(0, 100)], [r, s] = [rect(400, 300), rect(400, 400)]
  const lanes = [connect(p, r), connect(q, s)].map((id) => pts(id)[1][0])
  expect(Math.abs(lanes[0] - lanes[1])).toBeGreaterThanOrEqual(8)
})

test('a bent elbow keeps the corners the user gave it, whatever is in the way', () => {
  const a = rect(0, 0), b = rect(500, 0), arrow = connect(a, b)
  updateElements({ [arrow]: { points: [[100, 30], [160, 30], [160, 200], [440, 200], [440, 30], [500, 30]] } })
  const before = pts(arrow)
  expect(before.slice(1, -1)).toEqual([[160, 30], [160, 200], [440, 200], [440, 30]])
  rect(200, 180, 100, 60)
  expect(pts(arrow)).toEqual(before)
})

test('a label keeps off elements and arrow heads', () => {
  const a = rect(0, 0), b = rect(400, 0), arrow = connect(a, b, { text: 'label' })
  const label = () => lineLabel(byId(arrow) as LineElement, layoutLines(elements()).get(arrow)!.mid)
  expect(label().x + label().w / 2).toBeCloseTo(250)
  updateElements({ [b]: { x: 170 } })
  const l = label()
  for (const id of [a, b]) {
    const n = byId(id)!
    expect(l.x < n.x + n.w && l.x + l.w > n.x && l.y < n.y + n.h && l.y + l.h > n.y).toBe(false)
  }
})

test('re-routing only what a change affects gives the same result as starting over', () => {
  let seed = 7
  const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n
  const boxes = Array.from({ length: 16 }, (_, i) => rect((i % 4) * 220 + random(60), Math.floor(i / 4) * 160 + random(50)))
  for (let i = 0; i < 18; i++) {
    const a = random(16), b = (a + 1 + random(15)) % 16
    connect(boxes[a], boxes[b], { text: i % 3 ? '' : `label ${i}` })
  }
  for (let step = 0; step < 25; step++) {
    const id = boxes[random(16)], e = byId(id)!, before = layoutLines([...elements()])
    updateElements({ [id]: { x: e.x + random(81) - 40, y: e.y + random(81) - 40 } })
    const kept = layoutLines(elements())
    expect([...kept].some(([k, r]) => before.get(k) === r)).toBe(true)
    same(kept, fresh(elements()))
  }
  // Moving a part or all of it together.
  for (const ids of [boxes.slice(0, 6), boxes, elements().map((e) => e.id)]) {
    layoutLines([...elements()])
    updateElements(Object.fromEntries(ids.map((id) => [id, { x: byId(id)!.x + 30, y: byId(id)!.y - 10 }])))
    const kept = layoutLines(elements())
    same(kept, fresh(elements()))
  }
})
