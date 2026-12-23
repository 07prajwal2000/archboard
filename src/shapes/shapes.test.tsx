import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { makeElement, type ElementInput } from '../core/commands'
import type { ApiElement, Element, TableElement } from '../core/types'
import { catalog, catalogCategories } from './catalog'
import { brandIconCount, hasIcon, lucideIconCount, searchIcons } from './icons'
import { shapes } from './index'
import { getNodeAppearance, nodeShape } from './node'
import { templates } from './templates'
import { UI_KINDS } from './ui'

function checkBindingsAndIcons(items: ElementInput[], label: string) {
  const byId = new Map<string, Element>()
  for (const input of items) {
    const el = makeElement(input)
    expect(byId.has(el.id), `${label}: duplicate id ${el.id}`).toBe(false)
    byId.set(el.id, el)
  }

  for (const el of byId.values()) {
    if (el.type === 'node') {
      const iconId = el.icon ?? getNodeAppearance(el.kind).icon
      expect(hasIcon(iconId), `${label}: missing node icon ${iconId} for ${el.id}`).toBe(true)
    }
    if (el.type === 'line' || el.type === 'arrow') {
      for (const side of ['start', 'end'] as const) {
        const binding = el[side]
        if (!binding) continue
        const target = byId.get(binding.elementId)
        expect(target, `${label}: ${side} binding target ${binding.elementId} missing`).toBeTruthy()
        if (binding.portId && target) {
          const def = shapes[target.type]
          const ports = def?.ports?.(target as never) ?? []
          expect(
            ports.some((p) => p.id === binding.portId),
            `${label}: ${side} port ${binding.portId} missing on ${target.id}`,
          ).toBe(true)
        }
      }
    }
  }
}

describe('catalog', () => {
  test('ids are unique and cover all required categories', () => {
    const ids = catalog.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const required of [
      'Compute', 'Networking', 'Data', 'Messaging', 'Storage', 'Security',
      'Observability', 'Clients', 'External', 'Database schema', 'API', 'Frontend',
      'AI models', 'RAG', 'Agents', 'Harness',
    ]) {
      expect(catalogCategories, `missing category ${required}`).toContain(required)
    }
  })

  test('all catalog icons and created elements resolve cleanly', () => {
    for (const item of catalog) {
      expect(hasIcon(item.icon), `catalog ${item.id}: missing icon ${item.icon}`).toBe(true)
      const created = item.create()
      expect(created.length, `catalog ${item.id}: empty create()`).toBeGreaterThan(0)
      checkBindingsAndIcons(created, `catalog:${item.id}`)
    }
  })

  test('Frontend catalog includes all 22 wireframe blocks', () => {
    const frontendKinds = new Set(
      catalog.filter((c) => c.category === 'Frontend').flatMap((c) => c.create().map((e) => (e.type === 'ui' ? e.kind : ''))),
    )
    for (const kind of UI_KINDS) {
      expect(frontendKinds.has(kind), `missing wireframe kind ${kind}`).toBe(true)
    }
  })

  test('AI/RAG/Agents/Harness items ship useful default props', () => {
    const llm = catalog.find((c) => c.id === 'ai.llm')!.create()[0]
    expect(llm.type === 'node' && llm.props?.model).toBeTruthy()
    const chunker = catalog.find((c) => c.id === 'rag.chunker')!.create()[0]
    expect(chunker.type === 'node' && chunker.props?.chunk_size).toBeTruthy()
    const agent = catalog.find((c) => c.id === 'agent.core')!.create()[0]
    expect(agent.type === 'node' && agent.props?.max_turns).toBeTruthy()
  })
})

describe('templates', () => {
  test('ids are unique and cover all 11 required templates', () => {
    const ids = templates.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(templates.length).toBeGreaterThanOrEqual(11)
    for (const id of [
      'three-tier', 'microservices', 'event-driven-cqrs', 'url-shortener',
      'ecommerce-schema', 'crud-rest-api', 'login-wireframe', 'basic-rag',
      'advanced-rag', 'multi-agent-orchestrator', 'agent-harness',
    ]) {
      expect(ids).toContain(id)
    }
  })

  test('all template bindings, ports, and icons resolve', () => {
    for (const tpl of templates) {
      const elements = tpl.create()
      expect(elements.length, `template ${tpl.id}: empty`).toBeGreaterThan(0)
      checkBindingsAndIcons(elements, `template:${tpl.id}`)
    }
  })

  test('ecommerce schema uses port-bound crow’s foot arrows', () => {
    const tpl = templates.find((t) => t.id === 'ecommerce-schema')!
    const arrows = tpl.create().filter((e) => e.type === 'arrow')
    expect(arrows.length).toBeGreaterThanOrEqual(4)
    for (const a of arrows) {
      if (a.type !== 'arrow') continue
      expect(a.start?.portId).toBeTruthy()
      expect(a.end?.portId).toBeTruthy()
      expect(['one', 'many', 'zero-one', 'zero-many']).toContain(a.startHead)
      expect(['one', 'many', 'zero-one', 'zero-many']).toContain(a.endHead)
    }
  })

  test('templates have no overlapping boxes and no arrow route crossing a third node', () => {
    const segHitsBox = (p1: [number, number], p2: [number, number], box: { x: number; y: number; w: number; h: number }) => {
      const pad = 2
      const bx0 = box.x + pad
      const by0 = box.y + pad
      const bx1 = box.x + box.w - pad
      const by1 = box.y + box.h - pad
      if (Math.abs(p1[1] - p2[1]) < 0.01) {
        const y = p1[1]
        const x0 = Math.min(p1[0], p2[0])
        const x1 = Math.max(p1[0], p2[0])
        return y > by0 && y < by1 && x1 > bx0 && x0 < bx1
      }
      if (Math.abs(p1[0] - p2[0]) < 0.01) {
        const x = p1[0]
        const y0 = Math.min(p1[1], p2[1])
        const y1 = Math.max(p1[1], p2[1])
        return x > bx0 && x < bx1 && y1 > by0 && y0 < by1
      }
      // General segment vs axis-aligned box (Liang-Barsky)
      let t0 = 0
      let t1 = 1
      const dx = p2[0] - p1[0]
      const dy = p2[1] - p1[1]
      const checks: [number, number][] = [
        [-dx, p1[0] - bx0], [dx, bx1 - p1[0]],
        [-dy, p1[1] - by0], [dy, by1 - p1[1]],
      ]
      for (const [p, q] of checks) {
        if (Math.abs(p) < 1e-9) {
          if (q < 0) return false
        } else {
          const r = q / p
          if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r }
          else { if (r < t0) return false; if (r < t1) t1 = r }
        }
      }
      return t0 <= t1
    }

    const anchorWorld = (el: Element, binding: { anchor: [number, number]; portId?: string }): [number, number] => {
      const def = shapes[el.type]
      const port = binding.portId ? def?.ports?.(el as never)?.find((p) => p.id === binding.portId) : undefined
      if (port) return [el.x + (binding.anchor[0] <= 0 ? 0 : el.w), el.y + port.y]
      return [el.x + binding.anchor[0] * el.w, el.y + binding.anchor[1] * el.h]
    }

    const exitDir = (anchor: [number, number]): [number, number] =>
      anchor[0] <= 0 ? [-1, 0] : anchor[0] >= 1 ? [1, 0] : anchor[1] <= 0 ? [0, -1] : [0, 1]

    for (const tpl of templates) {
      if (tpl.id === 'login-wireframe') continue // nested wireframe controls intentionally live inside browser/card
      const els = tpl.create().map(makeElement)
      const boxes = els.filter((e) => e.type !== 'frame' && e.type !== 'arrow' && e.type !== 'line')
      const byId = new Map(boxes.map((b) => [b.id, b]))

      // 1. No overlapping boxes
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i]
          const b = boxes[j]
          const overlapX = a.x < b.x + b.w && a.x + a.w > b.x
          const overlapY = a.y < b.y + b.h && a.y + a.h > b.y
          expect(overlapX && overlapY, `${tpl.id}: overlap between ${a.id} and ${b.id}`).toBe(false)
        }
      }

      // 2. Check clean orthogonal elbow route (even without obstacle avoidance) crosses no third box
      for (const el of els) {
        if (el.type !== 'arrow' || !el.start || !el.end) continue
        const a = byId.get(el.start.elementId)
        const b = byId.get(el.end.elementId)
        if (!a || !b) continue
        const p = anchorWorld(a, el.start)
        const q = anchorWorld(b, el.end)
        const dA = exitDir(el.start.anchor)
        const dB = exitDir(el.end.anchor)

        // Build simple 1-bend or 2-bend orthogonal polyline matching anchor directions.
        const segs: [[number, number], [number, number]][] = []
        if (dA[0] !== 0 && dB[0] !== 0) {
          if (Math.abs(p[1] - q[1]) < 2) {
            segs.push([p, q])
          } else {
            const mx = (p[0] + q[0]) / 2
            segs.push([p, [mx, p[1]]], [[mx, p[1]], [mx, q[1]]], [[mx, q[1]], q])
          }
        } else if (dA[1] !== 0 && dB[1] !== 0) {
          if (Math.abs(p[0] - q[0]) < 2) {
            segs.push([p, q])
          } else {
            const stubY = dA[1] > 0 ? Math.max(p[1], q[1]) + 20 : Math.min(p[1], q[1]) - 20
            segs.push([p, [p[0], stubY]], [[p[0], stubY], [q[0], stubY]], [[q[0], stubY], q])
          }
        } else if (dA[0] !== 0 && dB[1] !== 0) {
          segs.push([p, [q[0], p[1]]], [[q[0], p[1]], q])
        } else {
          segs.push([p, [p[0], q[1]]], [[p[0], q[1]], q])
        }

        for (const other of boxes) {
          if (other.id === a.id || other.id === b.id) continue
          for (const [s1, s2] of segs) {
            expect(
              segHitsBox(s1, s2, other),
              `${tpl.id}: arrow ${a.id}->${b.id} (${el.text}) crosses ${other.id} via [${s1}]->[${s2}]`,
            ).toBe(false)
          }
        }
      }
    }
  })
})

describe('icons', () => {
  test('curated registry has substantial lucide and brand coverage and searches cleanly', () => {
    expect(lucideIconCount).toBeGreaterThanOrEqual(140)
    expect(brandIconCount).toBeGreaterThanOrEqual(110)
    expect(hasIcon('si:aws')).toBe(true)
    expect(hasIcon('si:azure')).toBe(true)
    expect(hasIcon('file:abc123')).toBe(true)
    const results = searchIcons('postgres')
    expect(results[0]?.id).toBe('si:postgresql')
  })
})

describe('shapes minSize, ports, and SVG output', () => {
  test('table minSize grows with rows and ports align inside height', () => {
    const base = makeElement({ type: 'table', name: 'users', columns: [] }) as TableElement
    const withCols = makeElement({
      type: 'table',
      name: 'users',
      columns: [
        { id: 'c1', name: 'id', dataType: 'uuid', pk: true, fk: false, unique: false, nullable: false },
        { id: 'c2', name: 'email', dataType: 'text', pk: false, fk: false, unique: true, nullable: false },
        { id: 'c3', name: 'bio', dataType: 'text', pk: false, fk: false, unique: false, nullable: true },
      ],
    }) as TableElement
    const min0 = shapes.table!.minSize!(base)
    const min3 = shapes.table!.minSize!(withCols)
    expect(min3.h).toBeGreaterThan(min0.h)
    const ports = shapes.table!.ports!(withCols)
    expect(ports.map((p) => p.id)).toEqual(['c1', 'c2', 'c3'])
    for (const p of ports) {
      expect(p.y).toBeGreaterThan(0)
      expect(p.y).toBeLessThan(min3.h)
    }
  })

  test('api minSize grows with endpoints and ports align inside height', () => {
    const base = makeElement({ type: 'api', name: 'API', baseUrl: '/v1', endpoints: [] }) as ApiElement
    const withEps = makeElement({
      type: 'api',
      name: 'API',
      baseUrl: '/v1',
      endpoints: [
        { id: 'e1', method: 'GET', path: '/a', summary: 'First', request: '', response: '' },
        { id: 'e2', method: 'POST', path: '/a', summary: 'Create', request: '{}', response: '{}' },
        { id: 'e3', method: 'DELETE', path: '/a/:id', summary: 'Remove', request: '', response: '' },
      ],
    }) as ApiElement
    const min0 = shapes.api!.minSize!(base)
    const min3 = shapes.api!.minSize!(withEps)
    expect(min3.h).toBeGreaterThan(min0.h)
    const ports = shapes.api!.ports!(withEps)
    expect(ports.map((p) => p.id)).toEqual(['e1', 'e2', 'e3'])
    for (const p of ports) {
      expect(p.y).toBeGreaterThan(0)
      expect(p.y).toBeLessThan(min3.h)
    }
  })

  test('node outlines distinguish datastores, queues, and external systems', () => {
    expect(getNodeAppearance('postgres').outline).toBe('datastore')
    expect(getNodeAppearance('kafka').outline).toBe('queue')
    expect(getNodeAppearance('stripe').outline).toBe('external')
    expect(getNodeAppearance('service').outline).toBe('card')
  })

  test('SVG Render output never uses foreignObject', () => {
    const samples: Element[] = [
      makeElement({ type: 'node', kind: 'postgres', text: 'DB', subtitle: 'Primary' }),
      makeElement({ type: 'node', kind: 'kafka', text: 'Queue', subtitle: 'Events' }),
      makeElement({ type: 'node', kind: 'stripe', text: 'Stripe', subtitle: 'Payments' }),
      makeElement({ type: 'node', kind: 'llm', text: 'LLM', props: { model: 'claude-sonnet-4' } }),
      makeElement({
        type: 'table',
        name: 'users',
        columns: [{ id: 'c1', name: 'id', dataType: 'uuid', pk: true, fk: false, unique: false, nullable: false }],
      }),
      makeElement({
        type: 'api',
        name: 'Users API',
        baseUrl: '/api',
        endpoints: [{ id: 'e1', method: 'GET', path: '/users', summary: 'List', request: '', response: '[]' }],
      }),
      ...UI_KINDS.map((kind) => makeElement({ type: 'ui', kind, text: kind })),
    ]
    for (const el of samples) {
      const def = shapes[el.type]
      expect(def?.Render).toBeTruthy()
      const Comp = def!.Render
      const svg = renderToStaticMarkup(<svg><Comp el={el as never} /></svg>)
      expect(svg).not.toContain('foreignObject')
    }
  })
})

describe('node icon sizing', () => {
  test('file: artwork gets a larger box than a built-in icon', () => {
    const node = (icon: string) => nodeShape.minSize!(makeElement({ type: 'node', text: 'A name long enough to set the width', icon }) as never).w
    expect(node('file:abc') - node('lucide:server')).toBe(8)
  })
})

describe('font size', () => {
  test('keeps growing every component past the old 18 px cap', () => {
    for (const type of ['node', 'table', 'api', 'ui'] as const) {
      const height = (fontSize: number) => shapes[type]!.minSize!(makeElement({ type, subtitle: 'sub', style: { fontSize } } as ElementInput) as never).h
      expect(height(48), type).toBeGreaterThan(height(24))
      expect(height(24), type).toBeGreaterThan(height(14))
    }
  })
})
