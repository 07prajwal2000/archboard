/** REST/WS API shape: header with base URL, endpoints with method badges, per-endpoint ports, keyboard editor with request/response drawers. */
import { useRef, useState } from 'react'
import { updateElements } from '../core/commands'
import type { ShapeDef } from '../core/contracts'
import type { ApiElement, Endpoint, HttpMethod } from '../core/types'
import { dashArray, fitText, fontFamily, measureText, resolveFill, resolveStroke, uid } from './measure'

const HEADER_H = 44
const ROW_H = 30
const PAD_X = 12
const METHOD_W = 50
const MIN_W = 320
const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'WS']

function methodBadgeStyle(method: HttpMethod): { bg: string; bgOpacity: number; fg: string; border: string; borderOpacity: number } {
  switch (method) {
    case 'GET':
      return { bg: 'var(--color-accent-soft)', bgOpacity: 1, fg: 'var(--color-accent)', border: 'var(--color-accent)', borderOpacity: 0.45 }
    case 'POST':
      return { bg: 'var(--color-ink)', bgOpacity: 0.08, fg: 'var(--color-ink)', border: 'var(--color-ink)', borderOpacity: 0.3 }
    case 'PUT':
      return { bg: 'var(--color-muted)', bgOpacity: 0.14, fg: 'var(--color-ink)', border: 'var(--color-muted)', borderOpacity: 0.4 }
    case 'PATCH':
      return { bg: 'var(--color-muted)', bgOpacity: 0.1, fg: 'var(--color-muted)', border: 'var(--color-line)', borderOpacity: 1 }
    case 'DELETE':
      return { bg: 'var(--color-danger)', bgOpacity: 0.12, fg: 'var(--color-danger)', border: 'var(--color-danger)', borderOpacity: 0.45 }
    case 'WS':
      return { bg: 'var(--color-accent)', bgOpacity: 0.12, fg: 'var(--color-accent)', border: 'var(--color-accent)', borderOpacity: 0.55 }
  }
}

export function apiMinSize(el: ApiElement): { w: number; h: number } {
  const nameW = measureText(el.name || 'API', 13, 'sans', 600)
  const baseW = measureText(el.baseUrl || '/api', 11, 'mono', 400)
  const headerW = Math.max(nameW + 32, baseW) + PAD_X * 2
  let maxRowW = 0
  for (const ep of el.endpoints) {
    const pathW = measureText(ep.path || '/', 11.5, 'mono', 500)
    const sumW = ep.summary ? measureText(ep.summary, 11, 'sans', 400) + 16 : 0
    const bodyW = ep.request || ep.response ? 18 : 0
    maxRowW = Math.max(maxRowW, PAD_X + METHOD_W + 10 + pathW + sumW + bodyW + PAD_X)
  }
  return {
    w: Math.ceil(Math.max(MIN_W, headerW, maxRowW)),
    h: HEADER_H + Math.max(1, el.endpoints.length) * ROW_H,
  }
}

export function apiPorts(el: ApiElement): { id: string; y: number }[] {
  return el.endpoints.map((ep, i) => ({
    id: ep.id,
    y: HEADER_H + i * ROW_H + ROW_H / 2,
  }))
}

function ApiEditor({ el, onDone }: { el: ApiElement; onDone: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())

  const commit = (name: string, baseUrl: string, endpoints: Endpoint[]) => {
    const next = { ...el, name, baseUrl, endpoints }
    const min = apiMinSize(next)
    updateElements({
      [el.id]: {
        name,
        baseUrl,
        endpoints,
        w: Math.max(el.w, min.w),
        h: Math.max(el.h, min.h),
      },
    })
  }

  const focusSelector = (selector: string) => {
    requestAnimationFrame(() => {
      const target = containerRef.current?.querySelector<HTMLElement>(selector)
      target?.focus()
    })
  }

  const addEndpointAt = (afterIndex: number) => {
    const id = uid()
    const ep: Endpoint = { id, method: 'GET', path: '/', summary: '', request: '', response: '' }
    const next = [...el.endpoints]
    next.splice(afterIndex + 1, 0, ep)
    commit(el.name, el.baseUrl, next)
    focusSelector(`[data-ep-path="${id}"]`)
  }

  const updateEp = (index: number, patch: Partial<Endpoint>) => {
    const next = el.endpoints.map((ep, i) => (i === index ? { ...ep, ...patch } : ep))
    commit(el.name, el.baseUrl, next)
  }

  const removeEp = (index: number) => {
    const removed = el.endpoints[index]
    const next = el.endpoints.filter((_, i) => i !== index)
    commit(el.name, el.baseUrl, next)
    if (removed && expanded.has(removed.id)) {
      setExpanded((prev) => {
        const copy = new Set(prev)
        copy.delete(removed.id)
        return copy
      })
    }
    const fallback = next[Math.min(index, next.length - 1)]
    if (fallback) focusSelector(`[data-ep-path="${fallback.id}"]`)
    else focusSelector('[data-api-name]')
  }

  const moveEp = (index: number, delta: -1 | 1, field: string) => {
    const target = index + delta
    if (target < 0 || target >= el.endpoints.length) return
    const next = [...el.endpoints]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    commit(el.name, el.baseUrl, next)
    focusSelector(`[data-ep-${field}="${moved.id}"]`)
  }

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div
      ref={containerRef}
      className="flex flex-col rounded border border-accent bg-panel text-ink shadow-sm"
      style={{ minWidth: Math.max(el.w, 460) }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onDone()
        }
      }}
    >
      <div className="flex flex-col gap-1 border-b border-line bg-raised px-2 py-1.5">
        <div className="flex items-center gap-1.5">
          <input
            data-api-name
            autoFocus
            aria-label="API name"
            className="min-w-0 flex-1 rounded border border-line bg-panel px-1.5 py-0.5 text-[12px] font-semibold text-ink outline-none focus:border-accent"
            value={el.name}
            onChange={(e) => commit(e.target.value, el.baseUrl, el.endpoints)}
          />
          <button
            type="button"
            className="rounded border border-line bg-panel px-1.5 py-0.5 text-[11px] text-ink hover:border-accent"
            onClick={() => addEndpointAt(el.endpoints.length - 1)}
          >
            + Endpoint
          </button>
          <button
            type="button"
            className="rounded bg-accent px-1.5 py-0.5 text-[11px] text-panel"
            onClick={onDone}
          >
            Done
          </button>
        </div>
        <input
          aria-label="Base URL"
          placeholder="/api/v1"
          className="w-full rounded border border-line bg-panel px-1.5 py-0.5 font-mono text-[11px] text-muted outline-none focus:border-accent focus:text-ink"
          value={el.baseUrl}
          onChange={(e) => commit(el.name, e.target.value, el.endpoints)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addEndpointAt(el.endpoints.length - 1)
            }
          }}
        />
      </div>

      <div className="flex flex-col divide-y divide-line">
        {el.endpoints.length === 0 && (
          <div className="px-2 py-2 text-[11px] text-muted">
            Press Enter or click + Endpoint to add a route.
          </div>
        )}
        {el.endpoints.map((ep, idx) => {
          const isOpen = expanded.has(ep.id)
          const hasBody = Boolean(ep.request.trim() || ep.response.trim())
          return (
            <div
              key={ep.id}
              className="flex flex-col"
              onKeyDown={(e) => {
                const target = e.target as HTMLElement
                const field = target.getAttribute('data-field') ?? 'path'
                if (e.altKey && e.key === 'ArrowUp') {
                  e.preventDefault()
                  e.stopPropagation()
                  moveEp(idx, -1, field)
                } else if (e.altKey && e.key === 'ArrowDown') {
                  e.preventDefault()
                  e.stopPropagation()
                  moveEp(idx, 1, field)
                } else if (e.altKey && e.key === 'Backspace') {
                  e.preventDefault()
                  e.stopPropagation()
                  removeEp(idx)
                } else if (e.key === 'Enter' && target.tagName === 'INPUT') {
                  e.preventDefault()
                  e.stopPropagation()
                  addEndpointAt(idx)
                }
              }}
            >
              <div className="flex items-center gap-1 px-2 py-1">
                <select
                  data-ep-method={ep.id}
                  data-field="method"
                  aria-label={`Endpoint ${idx + 1} method`}
                  className="w-[68px] shrink-0 rounded border border-line bg-canvas px-1 py-0.5 font-mono text-[10px] font-semibold text-ink outline-none focus:border-accent"
                  value={ep.method}
                  onChange={(e) => updateEp(idx, { method: e.target.value as HttpMethod })}
                >
                  {METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <input
                  data-ep-path={ep.id}
                  data-field="path"
                  aria-label={`Endpoint ${idx + 1} path`}
                  placeholder="/items/:id"
                  className="min-w-0 flex-1 rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink outline-none focus:border-accent"
                  value={ep.path}
                  onChange={(e) => updateEp(idx, { path: e.target.value })}
                />
                <input
                  data-ep-summary={ep.id}
                  data-field="summary"
                  aria-label={`Endpoint ${idx + 1} summary`}
                  placeholder="Summary"
                  className="w-32 shrink-0 rounded border border-line bg-canvas px-1.5 py-0.5 text-[11px] text-muted outline-none focus:border-accent focus:text-ink"
                  value={ep.summary}
                  onChange={(e) => updateEp(idx, { summary: e.target.value })}
                />
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-label={`Toggle bodies for endpoint ${idx + 1}`}
                  title="Request / response bodies"
                  className={`rounded border px-1 py-0.5 font-mono text-[10px] ${
                    isOpen || hasBody
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-canvas text-muted'
                  }`}
                  onClick={() => toggleExpand(ep.id)}
                >
                  {'{}'}
                </button>
                <button
                  type="button"
                  aria-label={`Remove endpoint ${idx + 1}`}
                  title="Remove (Alt+Backspace)"
                  className="rounded px-1 text-[12px] text-muted hover:bg-raised hover:text-danger"
                  onClick={() => removeEp(idx)}
                >
                  ×
                </button>
              </div>
              {isOpen && (
                <div className="grid grid-cols-2 gap-1.5 border-t border-line bg-canvas px-2 py-1.5">
                  <label className="flex flex-col gap-0.5">
                    <span className="font-mono text-[9.5px] uppercase text-muted">Request body</span>
                    <textarea
                      rows={3}
                      aria-label={`Endpoint ${idx + 1} request body`}
                      placeholder="{ }"
                      className="rounded border border-line bg-panel px-1.5 py-1 font-mono text-[10.5px] text-ink outline-none focus:border-accent"
                      value={ep.request}
                      onChange={(e) => updateEp(idx, { request: e.target.value })}
                    />
                  </label>
                  <label className="flex flex-col gap-0.5">
                    <span className="font-mono text-[9.5px] uppercase text-muted">Response body</span>
                    <textarea
                      rows={3}
                      aria-label={`Endpoint ${idx + 1} response body`}
                      placeholder="{ }"
                      className="rounded border border-line bg-panel px-1.5 py-1 font-mono text-[10.5px] text-ink outline-none focus:border-accent"
                      value={ep.response}
                      onChange={(e) => updateEp(idx, { response: e.target.value })}
                    />
                  </label>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className="border-t border-line bg-canvas px-2 py-1 text-[10px] text-muted">
        Tab next · Enter add row · Alt+↑/↓ reorder · {'{}'} bodies · Esc done
      </div>
    </div>
  )
}

export const apiShape: ShapeDef<ApiElement> = {
  minSize: apiMinSize,
  ports: apiPorts,
  Editor: ApiEditor,
  Render({ el }) {
    const min = apiMinSize(el)
    const w = Math.max(el.w, min.w)
    const h = Math.max(el.h, min.h)
    const stroke = resolveStroke(el.style, 'var(--color-ink)')
    const strokeIsAuto = el.style.stroke === 'auto'
    const fill = resolveFill(el.style, 'var(--color-panel)')
    const sw = Math.max(0.75, el.style.strokeWidth)
    const r = Math.min(Math.max(0, el.style.radius), 10)
    const headerPath = `M ${r},0 H ${w - r} A ${r},${r} 0 0 1 ${w},${r} V ${HEADER_H} H 0 V ${r} A ${r},${r} 0 0 1 ${r},0 Z`

    return (
      <g opacity={el.style.opacity}>
        <rect
          x={0}
          y={0}
          width={w}
          height={h}
          rx={r}
          ry={r}
          fill={fill}
          stroke={stroke}
          strokeOpacity={strokeIsAuto ? 0.55 : 1}
          strokeWidth={sw}
          strokeDasharray={dashArray(el.style.dash, sw)}
        />
        <path d={headerPath} fill="var(--color-raised)" />
        <line x1={0} y1={HEADER_H} x2={w} y2={HEADER_H} stroke="var(--color-line)" strokeWidth={1} />

        <text
          x={PAD_X}
          y={18}
          fontFamily={fontFamily('sans')}
          fontSize={12.5}
          fontWeight={600}
          fill="var(--color-ink)"
        >
          {fitText(el.name || 'API', Math.max(60, w - PAD_X * 2 - 28), 12.5, 'sans', 600)}
        </text>
        <text
          x={w - PAD_X}
          y={17}
          textAnchor="end"
          fontFamily={fontFamily('mono')}
          fontSize={10}
          fill="var(--color-muted)"
        >
          {el.endpoints.length}
        </text>
        <text
          x={PAD_X}
          y={34}
          fontFamily={fontFamily('mono')}
          fontSize={10.5}
          fill="var(--color-muted)"
        >
          {fitText(el.baseUrl || '/api', Math.max(60, w - PAD_X * 2), 10.5, 'mono', 400)}
        </text>

        {el.endpoints.length === 0 && (
          <text
            x={PAD_X}
            y={HEADER_H + ROW_H / 2 + 4}
            fontFamily={fontFamily('sans')}
            fontSize={11}
            fill="var(--color-muted)"
          >
            No endpoints
          </text>
        )}

        {el.endpoints.map((ep, i) => {
          const ry = HEADER_H + i * ROW_H
          const midY = ry + ROW_H / 2
          const badge = methodBadgeStyle(ep.method)
          const pathX = PAD_X + METHOD_W + 10
          const hasBody = Boolean(ep.request || ep.response)
          const bodyTagW = hasBody ? 18 : 0
          const rightEnd = w - PAD_X - bodyTagW
          const avail = Math.max(40, rightEnd - pathX)
          const rawPathW = measureText(ep.path || '/', 11.5, 'mono', 500)
          const rawSumW = ep.summary ? measureText(ep.summary, 11, 'sans', 400) : 0
          const pathMax = rawSumW > 0 ? Math.min(rawPathW, avail * 0.62) : avail
          const sumMax = Math.max(0, avail - pathMax - 12)

          return (
            <g key={ep.id}>
              {i > 0 && (
                <line x1={0} y1={ry} x2={w} y2={ry} stroke="var(--color-line)" strokeWidth={0.75} />
              )}

              <rect
                x={PAD_X}
                y={midY - 8.5}
                width={METHOD_W}
                height={17}
                rx={3}
                fill={badge.bg}
                fillOpacity={badge.bgOpacity}
                stroke={badge.border}
                strokeOpacity={badge.borderOpacity}
                strokeWidth={0.85}
              />
              <text
                x={PAD_X + METHOD_W / 2}
                y={midY + 3.4}
                textAnchor="middle"
                fontFamily={fontFamily('mono')}
                fontSize={9.5}
                fontWeight={600}
                fill={badge.fg}
              >
                {ep.method}
              </text>

              <text
                x={pathX}
                y={midY + 4}
                fontFamily={fontFamily('mono')}
                fontSize={11.5}
                fontWeight={500}
                fill="var(--color-ink)"
              >
                {fitText(ep.path || '/', Math.max(24, pathMax), 11.5, 'mono', 500)}
              </text>

              {ep.summary && sumMax >= 24 && (
                <text
                  x={rightEnd}
                  y={midY + 3.8}
                  textAnchor="end"
                  fontFamily={fontFamily('sans')}
                  fontSize={11}
                  fill="var(--color-muted)"
                >
                  {fitText(ep.summary, sumMax, 11, 'sans', 400)}
                </text>
              )}

              {hasBody && (
                <text
                  x={w - PAD_X}
                  y={midY + 3.4}
                  textAnchor="end"
                  fontFamily={fontFamily('mono')}
                  fontSize={9.5}
                  fill="var(--color-accent)"
                >
                  {'{}'}
                </text>
              )}

              <circle cx={0} cy={midY} r={2} fill="var(--color-panel)" stroke="var(--color-muted)" strokeOpacity={0.5} strokeWidth={0.9} />
              <circle cx={w} cy={midY} r={2} fill="var(--color-panel)" stroke="var(--color-muted)" strokeOpacity={0.5} strokeWidth={0.9} />
            </g>
          )
        })}
      </g>
    )
  },
}
