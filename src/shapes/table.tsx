/** Database table shape: header, typed columns with PK/FK/U/nullable marks, per-column ports, full keyboard editor. */
import { useRef } from 'react'
import { updateElements } from '../core/commands'
import type { ShapeDef } from '../core/contracts'
import type { Column, TableElement } from '../core/types'
import { dashArray, fitText, fontFamily, measureText, resolveFill, resolveStroke, uid } from './measure'

const HEADER_H = 34
const ROW_H = 26
const PAD_X = 12
const MIN_W = 240

function badgeList(col: Column): ('PK' | 'FK' | 'U')[] {
  const out: ('PK' | 'FK' | 'U')[] = []
  if (col.pk) out.push('PK')
  if (col.fk) out.push('FK')
  if (col.unique) out.push('U')
  return out
}

function badgesWidth(col: Column): number {
  const b = badgeList(col)
  if (!b.length) return 0
  return b.reduce((sum, label) => sum + (label === 'U' ? 14 : 20), 0) + (b.length - 1) * 3
}

export function tableMinSize(el: TableElement): { w: number; h: number } {
  const headerW = measureText(el.name || 'table', 12.5, 'sans', 600) + PAD_X * 2 + 44
  let maxBadges = 20
  let maxName = 60
  let maxType = 44
  let hasNullable = false
  for (const col of el.columns) {
    maxBadges = Math.max(maxBadges, badgesWidth(col))
    maxName = Math.max(maxName, measureText(col.name || 'column', 12, 'sans', col.pk ? 600 : 400))
    maxType = Math.max(maxType, measureText(col.dataType || 'text', 11, 'mono', 400))
    if (col.nullable) hasNullable = true
  }
  const rowW = PAD_X + maxBadges + 8 + maxName + 18 + maxType + (hasNullable ? 14 : 0) + PAD_X
  return {
    w: Math.ceil(Math.max(MIN_W, headerW, rowW)),
    h: HEADER_H + Math.max(1, el.columns.length) * ROW_H,
  }
}

export function tablePorts(el: TableElement): { id: string; y: number }[] {
  return el.columns.map((col, i) => ({
    id: col.id,
    y: HEADER_H + i * ROW_H + ROW_H / 2,
  }))
}

function TableEditor({ el, onDone }: { el: TableElement; onDone: () => void }) {
  const containerRef = useRef<HTMLDivElement>(null)

  const commit = (name: string, columns: Column[]) => {
    const next = { ...el, name, columns }
    const min = tableMinSize(next)
    updateElements({
      [el.id]: {
        name,
        columns,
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

  const addColumnAt = (afterIndex: number) => {
    const id = uid()
    const col: Column = { id, name: '', dataType: 'text', pk: false, fk: false, unique: false, nullable: true }
    const next = [...el.columns]
    next.splice(afterIndex + 1, 0, col)
    commit(el.name, next)
    focusSelector(`[data-col-name="${id}"]`)
  }

  const updateCol = (index: number, patch: Partial<Column>) => {
    const next = el.columns.map((c, i) => (i === index ? { ...c, ...patch } : c))
    commit(el.name, next)
  }

  const removeCol = (index: number) => {
    const next = el.columns.filter((_, i) => i !== index)
    commit(el.name, next)
    const fallback = next[Math.min(index, next.length - 1)]
    if (fallback) focusSelector(`[data-col-name="${fallback.id}"]`)
    else focusSelector('[data-table-name]')
  }

  const moveCol = (index: number, delta: -1 | 1, field: string) => {
    const target = index + delta
    if (target < 0 || target >= el.columns.length) return
    const next = [...el.columns]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    commit(el.name, next)
    focusSelector(`[data-col-${field}="${moved.id}"]`)
  }

  return (
    <div
      ref={containerRef}
      className="flex flex-col rounded border border-accent bg-panel text-ink shadow-sm"
      style={{ minWidth: Math.max(el.w, 380) }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onDone()
        }
      }}
    >
      <div className="flex items-center gap-1.5 border-b border-line bg-raised px-2 py-1.5">
        <input
          data-table-name
          autoFocus
          aria-label="Table name"
          className="min-w-0 flex-1 rounded border border-line bg-panel px-1.5 py-0.5 text-[12px] font-semibold text-ink outline-none focus:border-accent"
          value={el.name}
          onChange={(e) => commit(e.target.value, el.columns)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addColumnAt(el.columns.length - 1)
            }
          }}
        />
        <button
          type="button"
          className="rounded border border-line bg-panel px-1.5 py-0.5 text-[11px] text-ink hover:border-accent"
          onClick={() => addColumnAt(el.columns.length - 1)}
        >
          + Col
        </button>
        <button
          type="button"
          className="rounded bg-accent px-1.5 py-0.5 text-[11px] text-panel"
          onClick={onDone}
        >
          Done
        </button>
      </div>

      <div className="flex flex-col divide-y divide-line">
        {el.columns.length === 0 && (
          <div className="px-2 py-2 text-[11px] text-muted">
            Press Enter or click + Col to add a column.
          </div>
        )}
        {el.columns.map((col, idx) => (
          <div
            key={col.id}
            className="flex items-center gap-1 px-2 py-1"
            onKeyDown={(e) => {
              const target = e.target as HTMLElement
              const field = target.getAttribute('data-field') ?? 'name'
              if (e.altKey && e.key === 'ArrowUp') {
                e.preventDefault()
                e.stopPropagation()
                moveCol(idx, -1, field)
              } else if (e.altKey && e.key === 'ArrowDown') {
                e.preventDefault()
                e.stopPropagation()
                moveCol(idx, 1, field)
              } else if (e.altKey && e.key === 'Backspace') {
                e.preventDefault()
                e.stopPropagation()
                removeCol(idx)
              } else if (e.key === 'Enter' && target.tagName === 'INPUT') {
                e.preventDefault()
                e.stopPropagation()
                addColumnAt(idx)
              }
            }}
          >
            <input
              data-col-name={col.id}
              data-field="name"
              aria-label={`Column ${idx + 1} name`}
              placeholder="column_name"
              className="min-w-0 flex-1 rounded border border-line bg-canvas px-1.5 py-0.5 text-[11px] text-ink outline-none focus:border-accent"
              value={col.name}
              onChange={(e) => updateCol(idx, { name: e.target.value })}
            />
            <input
              data-col-type={col.id}
              data-field="type"
              aria-label={`Column ${idx + 1} type`}
              placeholder="type"
              className="w-24 shrink-0 rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink outline-none focus:border-accent"
              value={col.dataType}
              onChange={(e) => updateCol(idx, { dataType: e.target.value })}
            />
            {(
              [
                ['pk', 'PK', 'Primary key'],
                ['fk', 'FK', 'Foreign key'],
                ['unique', 'U', 'Unique'],
                ['nullable', '?', 'Nullable'],
              ] as const
            ).map(([prop, label, title]) => {
              const active = col[prop]
              return (
                <button
                  key={prop}
                  type="button"
                  data-field={prop}
                  aria-label={`${title} for column ${idx + 1}`}
                  aria-pressed={active}
                  title={title}
                  className={`rounded border px-1 py-0.5 font-mono text-[10px] ${
                    active
                      ? prop === 'pk'
                        ? 'border-accent bg-accent-soft text-accent'
                        : 'border-ink bg-raised text-ink'
                      : 'border-line bg-canvas text-muted'
                  }`}
                  onClick={() => updateCol(idx, { [prop]: !active })}
                >
                  {label}
                </button>
              )
            })}
            <button
              type="button"
              aria-label={`Remove column ${idx + 1}`}
              title="Remove (Alt+Backspace)"
              className="rounded px-1 text-[12px] text-muted hover:bg-raised hover:text-danger"
              onClick={() => removeCol(idx)}
            >
              ×
            </button>
          </div>
        ))}
      </div>
      <div className="border-t border-line bg-canvas px-2 py-1 text-[10px] text-muted">
        Tab next · Enter add row · Alt+↑/↓ reorder · Esc done
      </div>
    </div>
  )
}

export const tableShape: ShapeDef<TableElement> = {
  minSize: tableMinSize,
  ports: tablePorts,
  Editor: TableEditor,
  Render({ el }) {
    const min = tableMinSize(el)
    const w = Math.max(el.w, min.w)
    const h = Math.max(el.h, min.h)
    const stroke = resolveStroke(el.style, 'var(--color-ink)')
    const strokeIsAuto = el.style.stroke === 'auto'
    const fill = resolveFill(el.style, 'var(--color-panel)')
    const sw = Math.max(0.75, el.style.strokeWidth)
    const r = Math.min(Math.max(0, el.style.radius), 10)

    const headerPath = `M ${r},0 H ${w - r} A ${r},${r} 0 0 1 ${w},${r} V ${HEADER_H} H 0 V ${r} A ${r},${r} 0 0 1 ${r},0 Z`
    const maxBadges = Math.max(20, ...el.columns.map(badgesWidth))
    const nameX = PAD_X + maxBadges + 8
    const countText = String(el.columns.length)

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
        <line x1={Math.max(r, 4)} y1={1} x2={w - Math.max(r, 4)} y2={1} stroke="var(--color-accent)" strokeOpacity={0.85} strokeWidth={2} />
        <line x1={0} y1={HEADER_H} x2={w} y2={HEADER_H} stroke="var(--color-line)" strokeWidth={1} />

        {/* Small geometric table glyph */}
        <g transform={`translate(${PAD_X}, ${HEADER_H / 2 - 5.5})`} stroke="var(--color-accent)" strokeWidth={1.3} fill="none">
          <rect x={0} y={0} width={11} height={11} rx={1.5} />
          <line x1={0} y1={4} x2={11} y2={4} />
          <line x1={4.5} y1={4} x2={4.5} y2={11} />
        </g>

        <text
          x={PAD_X + 18}
          y={HEADER_H / 2 + 4.5}
          fontFamily={fontFamily('sans')}
          fontSize={12.5}
          fontWeight={600}
          fill="var(--color-ink)"
        >
          {fitText(el.name || 'table', Math.max(40, w - PAD_X * 2 - 42), 12.5, 'sans', 600)}
        </text>
        <text
          x={w - PAD_X}
          y={HEADER_H / 2 + 3.5}
          textAnchor="end"
          fontFamily={fontFamily('mono')}
          fontSize={10}
          fill="var(--color-muted)"
        >
          {countText}
        </text>

        {el.columns.length === 0 && (
          <text
            x={PAD_X}
            y={HEADER_H + ROW_H / 2 + 4}
            fontFamily={fontFamily('sans')}
            fontSize={11}
            fill="var(--color-muted)"
          >
            No columns
          </text>
        )}

        {el.columns.map((col, i) => {
          const ry = HEADER_H + i * ROW_H
          const midY = ry + ROW_H / 2
          const badges = badgeList(col)
          let bx = PAD_X
          const rightEnd = w - PAD_X
          const typeRight = col.nullable ? rightEnd - 12 : rightEnd
          const availForText = Math.max(40, typeRight - nameX - 10)
          const rawTypeW = measureText(col.dataType || 'text', 11, 'mono', 400)
          const typeW = Math.min(rawTypeW, availForText * 0.45)
          const nameW = Math.max(20, availForText - typeW - 10)

          return (
            <g key={col.id}>
              {i > 0 && (
                <line x1={0} y1={ry} x2={w} y2={ry} stroke="var(--color-line)" strokeWidth={0.75} />
              )}
              {badges.map((b) => {
                const bw = b === 'U' ? 14 : 20
                const x = bx
                bx += bw + 3
                const isPk = b === 'PK'
                return (
                  <g key={b}>
                    <rect
                      x={x}
                      y={midY - 7}
                      width={bw}
                      height={14}
                      rx={3}
                      fill={isPk ? 'var(--color-accent-soft)' : 'var(--color-raised)'}
                      stroke={isPk ? 'var(--color-accent)' : 'var(--color-line)'}
                      strokeOpacity={isPk ? 0.5 : 1}
                      strokeWidth={0.75}
                    />
                    <text
                      x={x + bw / 2}
                      y={midY + 3.2}
                      textAnchor="middle"
                      fontFamily={fontFamily('mono')}
                      fontSize={8.5}
                      fontWeight={600}
                      fill={isPk ? 'var(--color-accent)' : b === 'FK' ? 'var(--color-ink)' : 'var(--color-muted)'}
                    >
                      {b}
                    </text>
                  </g>
                )
              })}

              <text
                x={nameX}
                y={midY + 4}
                fontFamily={fontFamily('sans')}
                fontSize={12}
                fontWeight={col.pk ? 600 : 400}
                fill="var(--color-ink)"
              >
                {fitText(col.name || 'column', nameW, 12, 'sans', col.pk ? 600 : 400)}
              </text>

              <text
                x={typeRight}
                y={midY + 3.8}
                textAnchor="end"
                fontFamily={fontFamily('mono')}
                fontSize={11}
                fill="var(--color-muted)"
              >
                {fitText(col.dataType || 'text', Math.max(24, typeW), 11, 'mono', 400)}
              </text>

              {col.nullable && (
                <text
                  x={rightEnd}
                  y={midY + 3.8}
                  textAnchor="end"
                  fontFamily={fontFamily('mono')}
                  fontSize={11}
                  fill="var(--color-muted)"
                >
                  ?
                </text>
              )}

              {/* Subtle port ticks aligned with ShapeDef.ports */}
              <circle cx={0} cy={midY} r={2} fill="var(--color-panel)" stroke="var(--color-muted)" strokeOpacity={0.5} strokeWidth={0.9} />
              <circle cx={w} cy={midY} r={2} fill="var(--color-panel)" stroke="var(--color-muted)" strokeOpacity={0.5} strokeWidth={0.9} />
            </g>
          )
        })}
      </g>
    )
  },
}
