/** Everything the canvas can do from a key, menu or the command palette. */
import {
  Circle, Diamond, Eraser, Frame, Hand, Lock, Minus, MousePointer2, MoveUpRight, Pencil, Spotlight, Square, StickyNote, Type,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { byId, cloneElements, groupElements, reorder, ungroupElements, updateElements, type ElementPatch } from '../core/commands'
import type { Action } from '../core/contracts'
import { beginGesture, change, commitGesture, redo, setSelection, setTool, undo, useStore } from '../core/store'
import type { Element, Style, Tool } from '../core/types'
import { fit, isLine } from './box'
import { copyFromMenu, deleteSelection, pasteFromMenu } from './clipboard'
import { finishEdit, startEdit } from './edit'
import { boxOf, centerOf } from './geometry'
import { endDrag } from './gestures'
import { linePatch, ownPoints } from './line'
import { bake, boundsOf, canEdit, moving, translate, unitOf, unitsOf, withChildren } from './scene'
import { canvasApi, setView, useView } from './view'

const state = useStore.getState
const some = () => state().selection.length > 0
const count = (n: number) => () => unitsOf(state().selection, useView.getState().entered).length >= n
const selected = () => state().selection.map(byId).filter((e): e is Element => !!e)
const free = () => selected().filter((e) => !e.locked).map((e) => e.id)

/** Enter and arrow keys belong to buttons and lists while those have focus. */
const onCanvas = () => {
  const a = typeof document === 'undefined' ? null : document.activeElement
  return !a || a === document.body || !!a.closest('[data-canvas]')
}
const oneStep = (fn: () => void) => {
  beginGesture()
  fn()
  commitGesture()
}

function nudge(dx: number, dy: number) {
  // Holding the key down is one undo step.
  if (window.event instanceof KeyboardEvent) {
    beginGesture()
    window.addEventListener('keyup', commitGesture, { once: true })
  }
  translate(moving(free()), dx, dy)
}

function duplicate() {
  const ids = state().selection, source = bake(withChildren(ids))
  const copies = cloneElements(source, 20, 20)
  change((s) => ({ elements: [...s.elements, ...copies] }))
  setSelection(copies.filter((_, i) => ids.includes(source[i].id)).map((e) => e.id))
}

type Edge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'
function align(to: Edge) {
  const units = unitsOf(free(), useView.getState().entered), all = boundsOf(units.flat())
  oneStep(() => units.forEach((u) => {
    const b = boundsOf(u)
    const dx = to === 'left' ? all.x - b.x : to === 'right' ? all.x + all.w - b.x - b.w : to === 'center' ? all.x + all.w / 2 - b.x - b.w / 2 : 0
    const dy = to === 'top' ? all.y - b.y : to === 'bottom' ? all.y + all.h - b.y - b.h : to === 'middle' ? all.y + all.h / 2 - b.y - b.h / 2 : 0
    if (dx || dy) translate(moving(u.map((e) => e.id)), dx, dy)
  }))
}

/** Equal gaps between neighbours; the outermost two stay put. */
function distribute(axis: 'x' | 'y') {
  const size = axis === 'x' ? 'w' : 'h'
  const units = unitsOf(free(), useView.getState().entered).map((u) => ({ ids: u.map((e) => e.id), b: boundsOf(u) }))
    .sort((p, q) => p.b[axis] + p.b[size] / 2 - q.b[axis] - q.b[size] / 2)
  if (units.length < 3) return
  const first = units[0].b, last = units.at(-1)!.b
  const gap = (last[axis] + last[size] - first[axis] - units.reduce((n, u) => n + u.b[size], 0)) / (units.length - 1)
  oneStep(() => {
    let at = first[axis]
    for (const { ids, b } of units) {
      const d = at - b[axis]
      if (Math.abs(d) > 1e-6) translate(moving(ids), axis === 'x' ? d : 0, axis === 'y' ? d : 0)
      at += b[size] + gap
    }
  })
}

function flip(axis: 0 | 1) {
  const els = moving(free()), c = centerOf(boundsOf(els)), ids = new Set(els.map((e) => e.id))
  const mirror = (v: number) => 2 * c[axis] - v
  updateElements(Object.fromEntries(state().doc.elements.flatMap((e): [string, ElementPatch][] => {
    const patch: ElementPatch = {}
    if (ids.has(e.id)) {
      if (isLine(e)) Object.assign(patch, linePatch(ownPoints(e).map((p) => p.with(axis, mirror(p[axis])) as [number, number])))
      else {
        const f = fit(e)
        Object.assign(patch, axis ? { y: mirror(f.y + f.h) } : { x: mirror(f.x + f.w) }, { angle: f.angle ? Math.PI * 2 - f.angle : 0 })
        if (e.type === 'draw') {
          const { x, y, w, h } = boxOf(e.points)
          patch.points = e.points.map(([px, py]) => (axis ? [px, 2 * y + h - py] : [2 * x + w - px, py]))
        }
      }
    }
    // Attach points swap sides along with the element they are on.
    if (isLine(e)) for (const end of ['start', 'end'] as const) {
      const b = e[end]
      if (b && ids.has(b.elementId)) patch[end] = { ...b, anchor: b.anchor.with(axis, 1 - b.anchor[axis]) }
    }
    return Object.keys(patch).length ? [[e.id, patch]] : []
  })))
}

let copiedStyle: Style | null = null

function escape() {
  if (state().editing) return finishEdit()
  const { entered } = useView.getState()
  if (state().tool !== 'select') setTool('select')
  else if (entered) {
    // Step back out to the group that was opened.
    const member = state().doc.elements.find((e) => e.groupIds.includes(entered))
    const outer = member?.groupIds[member.groupIds.indexOf(entered) + 1] ?? null
    setView({ entered: outer })
    setSelection(member ? unitOf(member, outer) : [])
  } else setSelection([])
}

/** Anything still in progress has to land in history before history moves. */
const settled = (step: () => void) => () => {
  endDrag('cancel')
  finishEdit()
  commitGesture()
  step()
}

const tool = (id: Tool, label: string, icon: ReactNode, ...keys: string[]): Action =>
  ({ id: `tool.${id}`, label, group: 'Tools', keys, icon, run: () => setTool(id) })
const edit = (id: string, label: string, keys: string[], run: () => void, enabled?: () => boolean): Action =>
  ({ id: `edit.${id}`, label, group: 'Edit', keys, run, enabled })
const arrange = (id: string, label: string, keys: string[], run: () => void, enabled: () => boolean = some): Action =>
  ({ id: `arrange.${id}`, label, group: 'Arrange', keys, run, enabled })
const view = (id: string, label: string, keys: string[], run: () => void, enabled?: () => boolean): Action =>
  ({ id: `view.${id}`, label, group: 'View', keys, run, enabled })
const order = (to: Parameters<typeof reorder>[1]) => () => reorder(withChildren(state().selection).map((e) => e.id), to)
const i = { size: 16 }

// Shifted punctuation is listed twice because the key handler compares the typed character: shift+1 arrives as "!".

export const canvasActions: Action[] = [
  tool('select', 'Select', <MousePointer2 {...i} />, 'v', '1'),
  tool('hand', 'Hand', <Hand {...i} />, 'h'),
  tool('rect', 'Rectangle', <Square {...i} />, 'r', '2'),
  tool('diamond', 'Diamond', <Diamond {...i} />, 'd', '3'),
  tool('ellipse', 'Ellipse', <Circle {...i} />, 'o', '4'),
  tool('arrow', 'Arrow', <MoveUpRight {...i} />, 'a', '5'),
  tool('line', 'Line', <Minus {...i} />, 'l', '6'),
  tool('draw', 'Draw', <Pencil {...i} />, 'p', '7'),
  tool('text', 'Text', <Type {...i} />, 't', '8'),
  tool('note', 'Sticky note', <StickyNote {...i} />, 'n'),
  tool('eraser', 'Eraser', <Eraser {...i} />, 'e', '0'),
  tool('frame', 'Frame', <Frame {...i} />, 'f'),
  tool('laser', 'Laser pointer', <Spotlight {...i} />, 'k'),
  { id: 'tool.lock', label: 'Keep tool active', group: 'Tools', keys: ['q'], icon: <Lock {...i} />, run: () => useStore.setState((s) => ({ toolLocked: !s.toolLocked })) },

  edit('undo', 'Undo', ['mod+z'], settled(undo), () => state().past.length > 0 || !!state().gesture),
  edit('redo', 'Redo', ['mod+shift+z', 'mod+y'], settled(redo), () => state().future.length > 0),
  // The keyboard versions run on the browser's own clipboard events, see Canvas.
  edit('copy', 'Copy', ['mod+c'], () => { void copyFromMenu() }, some),
  edit('cut', 'Cut', ['mod+x'], () => { void copyFromMenu(true) }, some),
  edit('paste', 'Paste', ['mod+v'], () => { void pasteFromMenu() }),
  edit('duplicate', 'Duplicate', ['mod+d'], duplicate, some),
  edit('delete', 'Delete', ['delete', 'backspace'], deleteSelection, some),
  edit('selectAll', 'Select all', ['mod+a'], () => {
    setTool('select')
    setView({ entered: null })
    setSelection(state().doc.elements.filter((e) => !e.locked).map((e) => e.id))
  }),
  edit('edit', 'Edit text or content', ['enter'], () => startEdit(state().selection[0]), () => {
    const [e, more] = selected()
    return !!e && !more && canEdit(e) && onCanvas()
  }),
  edit('escape', 'Deselect or leave tool', ['escape'], escape, () => !document.querySelector(':popover-open')),
  edit('copyStyle', 'Copy style', ['mod+alt+c'], () => { copiedStyle = selected()[0]?.style ?? null }, some),
  edit('pasteStyle', 'Paste style', ['mod+alt+v'], () => {
    updateElements(Object.fromEntries(free().map((id) => [id, { style: copiedStyle! }])))
  }, () => some() && !!copiedStyle),

  arrange('group', 'Group', ['mod+g'], () => {
    groupElements(state().selection)
    setView({ entered: null })
  }, count(2)),
  arrange('ungroup', 'Ungroup', ['mod+shift+g'], () => {
    ungroupElements(state().selection)
    setView({ entered: null })
  }, () => selected().some((e) => e.groupIds.length > 0)),
  arrange('forward', 'Bring forward', ['mod+]'], order('forward')),
  arrange('backward', 'Send backward', ['mod+['], order('backward')),
  arrange('front', 'Bring to front', ['mod+shift+]'], order('front')),
  arrange('back', 'Send to back', ['mod+shift+['], order('back')),
  arrange('alignLeft', 'Align left', ['mod+shift+arrowleft'], () => align('left'), count(2)),
  arrange('alignCenter', 'Align horizontal centers', [], () => align('center'), count(2)),
  arrange('alignRight', 'Align right', ['mod+shift+arrowright'], () => align('right'), count(2)),
  arrange('alignTop', 'Align top', ['mod+shift+arrowup'], () => align('top'), count(2)),
  arrange('alignMiddle', 'Align vertical centers', [], () => align('middle'), count(2)),
  arrange('alignBottom', 'Align bottom', ['mod+shift+arrowdown'], () => align('bottom'), count(2)),
  arrange('distributeX', 'Distribute horizontally', ['alt+h'], () => distribute('x'), count(3)),
  arrange('distributeY', 'Distribute vertically', ['alt+v'], () => distribute('y'), count(3)),
  arrange('flipX', 'Flip horizontal', ['shift+h'], () => flip(0)),
  arrange('flipY', 'Flip vertical', ['shift+v'], () => flip(1)),
  arrange('lock', 'Lock or unlock', ['mod+shift+l'], () => {
    const locked = !selected().every((e) => e.locked)
    updateElements(Object.fromEntries(state().selection.map((id) => [id, { locked }])))
  }),
  ...([['left', -1, 0], ['right', 1, 0], ['up', 0, -1], ['down', 0, 1]] as const).flatMap(([dir, x, y]) => [
    arrange(`nudge.${dir}`, `Move ${dir}`, [`arrow${dir}`], () => nudge(x, y), () => some() && onCanvas()),
    arrange(`nudge10.${dir}`, `Move ${dir} by 10`, [`shift+arrow${dir}`], () => nudge(x * 10, y * 10), () => some() && onCanvas()),
  ]),

  view('zoomIn', 'Zoom in', ['mod+=', 'mod++'], canvasApi.zoomIn),
  view('zoomOut', 'Zoom out', ['mod+-'], canvasApi.zoomOut),
  view('zoomReset', 'Zoom to 100%', ['mod+0'], () => canvasApi.zoomTo(1)),
  view('zoomFit', 'Zoom to fit', ['shift+1'], () => canvasApi.zoomToFit()),
  view('zoomSelection', 'Zoom to selection', ['shift+2'], () => canvasApi.zoomToFit(state().selection), some),
  view('grid', 'Toggle grid', ["mod+'"], () => useStore.setState((s) => ({ grid: !s.grid }))),
  view('snap', 'Toggle snapping', ['alt+s'], () => useStore.setState((s) => ({ snap: !s.snap }))),
]
