/** Low-fidelity, tidy wireframe UI blocks drawn with pure SVG (no foreignObject). */
import { updateElements } from '../core/commands'
import type { ShapeDef } from '../core/contracts'
import type { UiElement } from '../core/types'
import { dashArray, fitText, fontFamily, resolveFill, resolveStroke } from './measure'

export const UI_KINDS = [
  'browser', 'phone', 'navbar', 'sidebar', 'tabs', 'button', 'input', 'textarea', 'select',
  'checkbox', 'radio', 'toggle', 'table', 'card', 'modal', 'avatar', 'image', 'chart',
  'list', 'breadcrumb', 'pagination', 'toast',
] as const

export type UiKind = (typeof UI_KINDS)[number]

const MIN_SIZES: Record<UiKind, { w: number; h: number }> = {
  browser: { w: 360, h: 240 },
  phone: { w: 220, h: 420 },
  navbar: { w: 320, h: 44 },
  sidebar: { w: 150, h: 220 },
  tabs: { w: 240, h: 34 },
  button: { w: 96, h: 34 },
  input: { w: 180, h: 36 },
  textarea: { w: 200, h: 78 },
  select: { w: 170, h: 36 },
  checkbox: { w: 110, h: 22 },
  radio: { w: 110, h: 22 },
  toggle: { w: 100, h: 24 },
  table: { w: 280, h: 140 },
  card: { w: 200, h: 120 },
  modal: { w: 280, h: 180 },
  avatar: { w: 36, h: 36 },
  image: { w: 160, h: 100 },
  chart: { w: 220, h: 130 },
  list: { w: 180, h: 116 },
  breadcrumb: { w: 200, h: 24 },
  pagination: { w: 210, h: 30 },
  toast: { w: 220, h: 44 },
}

export function uiMinSize(el: UiElement): { w: number; h: number } {
  const kind = el.kind as UiKind
  return MIN_SIZES[kind] ?? { w: 120, h: 36 }
}

const listOf = (raw: string | undefined, fallback: string[]) =>
  raw ? raw.split(',').map((s) => s.trim()).filter(Boolean) : fallback

function UiEditor({ el, onDone }: { el: UiElement; onDone: () => void }) {
  const patch = (next: Partial<UiElement>) => updateElements({ [el.id]: next })
  return (
    <div
      className="flex flex-col gap-1.5 rounded border border-accent bg-panel p-2 text-ink shadow-sm"
      style={{ minWidth: Math.max(el.w, 210) }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onDone()
        }
      }}
    >
      <div className="font-mono text-[10px] uppercase text-muted">{el.kind}</div>
      <input
        autoFocus
        aria-label="Wireframe label"
        placeholder="Label"
        className="w-full rounded border border-line bg-canvas px-1.5 py-1 text-[12px] text-ink outline-none focus:border-accent"
        value={el.text}
        onChange={(e) => patch({ text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onDone()
          }
        }}
      />
      {(el.kind === 'tabs' || el.kind === 'sidebar' || el.kind === 'list' || el.kind === 'breadcrumb' || el.kind === 'navbar' || el.kind === 'table') && (
        <input
          aria-label="Items (comma separated)"
          placeholder="Item 1, Item 2, Item 3"
          className="w-full rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10.5px] text-muted outline-none focus:border-accent focus:text-ink"
          value={el.props.items ?? ''}
          onChange={(e) => patch({ props: { ...el.props, items: e.target.value } })}
        />
      )}
      {(el.kind === 'input' || el.kind === 'textarea' || el.kind === 'select') && (
        <input
          aria-label="Placeholder"
          placeholder="Placeholder"
          className="w-full rounded border border-line bg-canvas px-1.5 py-0.5 text-[11px] text-muted outline-none focus:border-accent focus:text-ink"
          value={el.props.placeholder ?? ''}
          onChange={(e) => patch({ props: { ...el.props, placeholder: e.target.value } })}
        />
      )}
      {el.kind === 'browser' && (
        <input
          aria-label="URL"
          placeholder="https://app.example.com"
          className="w-full rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10.5px] text-muted outline-none focus:border-accent focus:text-ink"
          value={el.props.url ?? ''}
          onChange={(e) => patch({ props: { ...el.props, url: e.target.value } })}
        />
      )}
      {(el.kind === 'checkbox' || el.kind === 'radio' || el.kind === 'toggle') && (
        <label className="flex items-center gap-1.5 text-[11px] text-muted">
          <input
            type="checkbox"
            checked={el.props.checked === 'true'}
            onChange={(e) => patch({ props: { ...el.props, checked: e.target.checked ? 'true' : 'false' } })}
          />
          Checked / On
        </label>
      )}
      <div className="flex justify-end">
        <button type="button" className="rounded bg-accent px-2 py-0.5 text-[10px] text-panel" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  )
}

export const uiShape: ShapeDef<UiElement> = {
  minSize: uiMinSize,
  Editor: UiEditor,
  Render({ el }) {
    const min = uiMinSize(el)
    const w = Math.max(el.w, min.w)
    const h = Math.max(el.h, min.h)
    const stroke = resolveStroke(el.style, 'var(--color-muted)')
    const fill = resolveFill(el.style, 'var(--color-panel)')
    const sw = Math.max(1, Math.min(2, el.style.strokeWidth))
    const dash = dashArray(el.style.dash, sw)
    const r = Math.min(Math.max(0, el.style.radius), 10)
    const sans = fontFamily('sans')
    const mono = fontFamily('mono')

    const frame = (radius = r, bg = fill) => (
      <rect x={0} y={0} width={w} height={h} rx={radius} ry={radius} fill={bg} stroke={stroke} strokeOpacity={0.75} strokeWidth={sw} strokeDasharray={dash} />
    )

    const content = (() => {
      switch (el.kind) {
        case 'browser': {
          const barH = 30
          const url = el.props.url || 'https://app.example.com'
          return (
            <g>
              {frame(8)}
              <path d={`M 8,0 H ${w - 8} A 8,8 0 0 1 ${w},8 V ${barH} H 0 V 8 A 8,8 0 0 1 8,0 Z`} fill="var(--color-raised)" />
              <line x1={0} y1={barH} x2={w} y2={barH} stroke="var(--color-line)" strokeWidth={1} />
              <circle cx={14} cy={barH / 2} r={3} fill="var(--color-line)" />
              <circle cx={26} cy={barH / 2} r={3} fill="var(--color-line)" />
              <circle cx={38} cy={barH / 2} r={3} fill="var(--color-line)" />
              <rect x={54} y={6} width={Math.max(40, w - 70)} height={18} rx={4} fill="var(--color-panel)" stroke="var(--color-line)" strokeWidth={1} />
              <text x={62} y={18.5} fontFamily={mono} fontSize={10} fill="var(--color-muted)">
                {fitText(url, Math.max(24, w - 88), 10, 'mono')}
              </text>
              {el.text && (
                <text x={14} y={barH + 22} fontFamily={sans} fontSize={12} fontWeight={600} fill="var(--color-muted)">
                  {fitText(el.text, Math.max(40, w - 28), 12, 'sans', 600)}
                </text>
              )}
            </g>
          )
        }
        case 'phone': {
          const notchW = Math.min(72, w * 0.34)
          return (
            <g>
              {frame(24)}
              <rect x={w / 2 - notchW / 2} y={8} width={notchW} height={14} rx={7} fill="var(--color-raised)" stroke="var(--color-line)" strokeWidth={0.75} />
              <line x1={w / 2 - 28} y1={h - 12} x2={w / 2 + 28} y2={h - 12} stroke="var(--color-muted)" strokeWidth={2.5} strokeLinecap="round" strokeOpacity={0.5} />
              {el.text && (
                <text x={w / 2} y={44} textAnchor="middle" fontFamily={sans} fontSize={11.5} fontWeight={600} fill="var(--color-muted)">
                  {fitText(el.text, Math.max(40, w - 32), 11.5, 'sans', 600)}
                </text>
              )}
            </g>
          )
        }
        case 'navbar': {
          const items = listOf(el.props.items, ['Overview', 'Docs', 'Settings'])
          return (
            <g>
              {frame(4)}
              <rect x={12} y={h / 2 - 7} width={14} height={14} rx={3} fill="var(--color-accent)" fillOpacity={0.8} />
              <text x={34} y={h / 2 + 4} fontFamily={sans} fontSize={12} fontWeight={600} fill="var(--color-ink)">
                {fitText(el.text || 'App', 90, 12, 'sans', 600)}
              </text>
              {items.slice(0, 4).map((item, i) => (
                <text key={item + i} x={Math.min(w - 24, 122 + i * 62)} y={h / 2 + 4} fontFamily={sans} fontSize={11} fill="var(--color-muted)">
                  {fitText(item, 54, 11)}
                </text>
              ))}
            </g>
          )
        }
        case 'sidebar': {
          const items = listOf(el.props.items, ['Dashboard', 'Projects', 'Users', 'Billing', 'Settings'])
          return (
            <g>
              {frame(4, 'var(--color-raised)')}
              <text x={14} y={24} fontFamily={sans} fontSize={11.5} fontWeight={600} fill="var(--color-ink)">
                {fitText(el.text || 'Menu', w - 28, 11.5, 'sans', 600)}
              </text>
              <line x1={0} y1={34} x2={w} y2={34} stroke="var(--color-line)" strokeWidth={1} />
              {items.map((item, i) => {
                const y = 46 + i * 28
                if (y + 20 > h) return null
                const active = i === 0
                return (
                  <g key={item + i}>
                    {active && <rect x={8} y={y - 3} width={w - 16} height={22} rx={4} fill="var(--color-accent-soft)" />}
                    <rect x={16} y={y + 4} width={8} height={8} rx={2} fill={active ? 'var(--color-accent)' : 'var(--color-line)'} />
                    <text x={30} y={y + 12} fontFamily={sans} fontSize={11} fontWeight={active ? 600 : 400} fill={active ? 'var(--color-accent)' : 'var(--color-muted)'}>
                      {fitText(item, w - 42, 11)}
                    </text>
                  </g>
                )
              })}
            </g>
          )
        }
        case 'tabs': {
          const items = listOf(el.props.items, ['General', 'Security', 'API'])
          const tw = Math.max(48, w / Math.max(1, items.length))
          return (
            <g>
              <line x1={0} y1={h - 1} x2={w} y2={h - 1} stroke="var(--color-line)" strokeWidth={1.25} />
              {items.map((item, i) => {
                const active = i === 0
                const tx = i * tw
                return (
                  <g key={item + i}>
                    <text x={tx + tw / 2} y={h / 2 + 3} textAnchor="middle" fontFamily={sans} fontSize={11.5} fontWeight={active ? 600 : 400} fill={active ? 'var(--color-accent)' : 'var(--color-muted)'}>
                      {fitText(item, tw - 10, 11.5)}
                    </text>
                    {active && <line x1={tx + 6} y1={h - 1.5} x2={tx + tw - 6} y2={h - 1.5} stroke="var(--color-accent)" strokeWidth={2} />}
                  </g>
                )
              })}
            </g>
          )
        }
        case 'button': {
          const primary = el.props.variant !== 'secondary'
          return (
            <g>
              <rect
                x={0}
                y={0}
                width={w}
                height={h}
                rx={r}
                ry={r}
                fill={primary ? 'var(--color-accent)' : 'var(--color-panel)'}
                stroke={primary ? 'var(--color-accent)' : stroke}
                strokeWidth={sw}
              />
              <text
                x={w / 2}
                y={h / 2 + 4}
                textAnchor="middle"
                fontFamily={sans}
                fontSize={12}
                fontWeight={600}
                fill={primary ? 'var(--color-panel)' : 'var(--color-ink)'}
              >
                {fitText(el.text || 'Button', w - 16, 12, 'sans', 600)}
              </text>
            </g>
          )
        }
        case 'input': {
          const hasLabel = Boolean(el.text)
          const boxY = hasLabel ? 14 : 0
          const boxH = Math.max(22, h - boxY)
          return (
            <g>
              {hasLabel && (
                <text x={0} y={10} fontFamily={sans} fontSize={10.5} fontWeight={500} fill="var(--color-ink)">
                  {fitText(el.text, w, 10.5, 'sans', 500)}
                </text>
              )}
              <rect x={0} y={boxY} width={w} height={boxH} rx={4} fill="var(--color-panel)" stroke={stroke} strokeOpacity={0.75} strokeWidth={sw} />
              <text x={10} y={boxY + boxH / 2 + 4} fontFamily={sans} fontSize={11.5} fill="var(--color-muted)">
                {fitText(el.props.placeholder || 'Enter value…', w - 20, 11.5)}
              </text>
            </g>
          )
        }
        case 'textarea': {
          const hasLabel = Boolean(el.text)
          const boxY = hasLabel ? 14 : 0
          const boxH = Math.max(44, h - boxY)
          return (
            <g>
              {hasLabel && (
                <text x={0} y={10} fontFamily={sans} fontSize={10.5} fontWeight={500} fill="var(--color-ink)">
                  {fitText(el.text, w, 10.5, 'sans', 500)}
                </text>
              )}
              <rect x={0} y={boxY} width={w} height={boxH} rx={4} fill="var(--color-panel)" stroke={stroke} strokeOpacity={0.75} strokeWidth={sw} />
              <text x={10} y={boxY + 18} fontFamily={sans} fontSize={11} fill="var(--color-muted)">
                {fitText(el.props.placeholder || 'Write message…', w - 20, 11)}
              </text>
              <path d={`M ${w - 10},${h - 4} L ${w - 4},${h - 10} M ${w - 6},${h - 4} L ${w - 4},${h - 6}`} stroke="var(--color-muted)" strokeWidth={1} strokeOpacity={0.6} />
            </g>
          )
        }
        case 'select': {
          const hasLabel = Boolean(el.text)
          const boxY = hasLabel ? 14 : 0
          const boxH = Math.max(22, h - boxY)
          return (
            <g>
              {hasLabel && (
                <text x={0} y={10} fontFamily={sans} fontSize={10.5} fontWeight={500} fill="var(--color-ink)">
                  {fitText(el.text, w, 10.5, 'sans', 500)}
                </text>
              )}
              <rect x={0} y={boxY} width={w} height={boxH} rx={4} fill="var(--color-panel)" stroke={stroke} strokeOpacity={0.75} strokeWidth={sw} />
              <text x={10} y={boxY + boxH / 2 + 4} fontFamily={sans} fontSize={11.5} fill="var(--color-ink)">
                {fitText(el.props.placeholder || 'Select option', w - 34, 11.5)}
              </text>
              <path d={`M ${w - 18},${boxY + boxH / 2 - 2} L ${w - 13},${boxY + boxH / 2 + 3} L ${w - 8},${boxY + boxH / 2 - 2}`} fill="none" stroke="var(--color-muted)" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          )
        }
        case 'checkbox': {
          const on = el.props.checked !== 'false'
          return (
            <g>
              <rect x={0} y={h / 2 - 7} width={14} height={14} rx={3} fill={on ? 'var(--color-accent)' : 'var(--color-panel)'} stroke={on ? 'var(--color-accent)' : stroke} strokeWidth={1.25} />
              {on && <path d={`M 3.5,${h / 2} L 6,${h / 2 + 2.8} L 10.5,${h / 2 - 2.8}`} fill="none" stroke="var(--color-panel)" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />}
              <text x={22} y={h / 2 + 4} fontFamily={sans} fontSize={11.5} fill="var(--color-ink)">
                {fitText(el.text || 'Checkbox', Math.max(20, w - 24), 11.5)}
              </text>
            </g>
          )
        }
        case 'radio': {
          const on = el.props.checked !== 'false'
          return (
            <g>
              <circle cx={7} cy={h / 2} r={7} fill="var(--color-panel)" stroke={on ? 'var(--color-accent)' : stroke} strokeWidth={1.25} />
              {on && <circle cx={7} cy={h / 2} r={3.5} fill="var(--color-accent)" />}
              <text x={22} y={h / 2 + 4} fontFamily={sans} fontSize={11.5} fill="var(--color-ink)">
                {fitText(el.text || 'Option', Math.max(20, w - 24), 11.5)}
              </text>
            </g>
          )
        }
        case 'toggle': {
          const on = el.props.checked !== 'false'
          return (
            <g>
              <rect x={0} y={h / 2 - 9} width={34} height={18} rx={9} fill={on ? 'var(--color-accent)' : 'var(--color-line)'} />
              <circle cx={on ? 25 : 9} cy={h / 2} r={6.5} fill="var(--color-panel)" />
              <text x={42} y={h / 2 + 4} fontFamily={sans} fontSize={11.5} fill="var(--color-ink)">
                {fitText(el.text || 'Toggle', Math.max(20, w - 44), 11.5)}
              </text>
            </g>
          )
        }
        case 'table': {
          const headers = listOf(el.props.items, ['Name', 'Role', 'Status'])
          const colW = w / headers.length
          const rowH = 26
          const rows = Math.max(2, Math.floor((h - 28) / rowH))
          return (
            <g>
              {frame(4)}
              <path d={`M 4,0 H ${w - 4} A 4,4 0 0 1 ${w},4 V 28 H 0 V 4 A 4,4 0 0 1 4,0 Z`} fill="var(--color-raised)" />
              <line x1={0} y1={28} x2={w} y2={28} stroke="var(--color-line)" strokeWidth={1} />
              {headers.map((head, i) => (
                <text key={head + i} x={i * colW + 10} y={18} fontFamily={sans} fontSize={11} fontWeight={600} fill="var(--color-ink)">
                  {fitText(head, colW - 14, 11, 'sans', 600)}
                </text>
              ))}
              {Array.from({ length: rows }).map((_, rIdx) => {
                const y = 28 + rIdx * rowH
                return (
                  <g key={rIdx}>
                    {rIdx > 0 && <line x1={0} y1={y} x2={w} y2={y} stroke="var(--color-line)" strokeWidth={0.75} />}
                    {headers.map((__, cIdx) => (
                      <rect key={cIdx} x={cIdx * colW + 10} y={y + rowH / 2 - 3.5} width={Math.max(20, colW * (cIdx === 0 ? 0.62 : 0.45))} height={7} rx={2} fill="var(--color-line)" />
                    ))}
                  </g>
                )
              })}
            </g>
          )
        }
        case 'card':
          return (
            <g>
              {frame(6)}
              <text x={14} y={24} fontFamily={sans} fontSize={12.5} fontWeight={600} fill="var(--color-ink)">
                {fitText(el.text || 'Card title', w - 28, 12.5, 'sans', 600)}
              </text>
              <line x1={14} y1={36} x2={w - 14} y2={36} stroke="var(--color-line)" strokeWidth={1} />
              {el.props.blank !== 'true' && (
                <>
                  <rect x={14} y={48} width={Math.max(30, (w - 28) * 0.88)} height={8} rx={2} fill="var(--color-line)" />
                  <rect x={14} y={64} width={Math.max(30, (w - 28) * 0.68)} height={8} rx={2} fill="var(--color-line)" />
                  <rect x={14} y={h - 32} width={68} height={20} rx={4} fill="var(--color-accent-soft)" />
                </>
              )}
            </g>
          )
        case 'modal':
          return (
            <g>
              {frame(8)}
              <text x={16} y={26} fontFamily={sans} fontSize={13} fontWeight={600} fill="var(--color-ink)">
                {fitText(el.text || 'Confirm action', w - 52, 13, 'sans', 600)}
              </text>
              <path d={`M ${w - 24},17 L ${w - 16},25 M ${w - 16},17 L ${w - 24},25`} stroke="var(--color-muted)" strokeWidth={1.4} strokeLinecap="round" />
              <line x1={0} y1={40} x2={w} y2={40} stroke="var(--color-line)" strokeWidth={1} />
              <rect x={16} y={56} width={Math.max(40, (w - 32) * 0.9)} height={8} rx={2} fill="var(--color-line)" />
              <rect x={16} y={72} width={Math.max(40, (w - 32) * 0.7)} height={8} rx={2} fill="var(--color-line)" />
              <line x1={0} y1={h - 46} x2={w} y2={h - 46} stroke="var(--color-line)" strokeWidth={1} />
              <rect x={w - 148} y={h - 34} width={62} height={24} rx={4} fill="var(--color-panel)" stroke="var(--color-line)" strokeWidth={1} />
              <text x={w - 117} y={h - 18.5} textAnchor="middle" fontFamily={sans} fontSize={11} fill="var(--color-ink)">Cancel</text>
              <rect x={w - 78} y={h - 34} width={62} height={24} rx={4} fill="var(--color-accent)" />
              <text x={w - 47} y={h - 18.5} textAnchor="middle" fontFamily={sans} fontSize={11} fontWeight={600} fill="var(--color-panel)">Save</text>
            </g>
          )
        case 'avatar': {
          const rad = Math.min(w, h) / 2
          const initials = (el.text || 'AB').slice(0, 2).toUpperCase()
          return (
            <g>
              <circle cx={rad} cy={rad} r={rad - 0.75} fill="var(--color-accent-soft)" stroke="var(--color-accent)" strokeOpacity={0.4} strokeWidth={1} />
              <text x={rad} y={rad + 4.5} textAnchor="middle" fontFamily={sans} fontSize={Math.max(10, rad * 0.65)} fontWeight={600} fill="var(--color-accent)">
                {initials}
              </text>
            </g>
          )
        }
        case 'image':
          return (
            <g>
              {frame(4, 'var(--color-raised)')}
              <line x1={0} y1={0} x2={w} y2={h} stroke="var(--color-line)" strokeWidth={1} />
              <line x1={w} y1={0} x2={0} y2={h} stroke="var(--color-line)" strokeWidth={1} />
              <rect x={w / 2 - 22} y={h / 2 - 14} width={44} height={28} rx={3} fill="var(--color-panel)" stroke="var(--color-muted)" strokeWidth={1} />
              <circle cx={w / 2 - 10} cy={h / 2 - 4} r={3} fill="var(--color-muted)" fillOpacity={0.6} />
              <path d={`M ${w / 2 - 18},${h / 2 + 10} L ${w / 2 - 6},${h / 2 - 1} L ${w / 2 + 3},${h / 2 + 6} L ${w / 2 + 10},${h / 2 + 1} L ${w / 2 + 18},${h / 2 + 10}`} fill="none" stroke="var(--color-muted)" strokeWidth={1.2} />
            </g>
          )
        case 'chart': {
          const bars = [0.35, 0.62, 0.48, 0.85, 0.56, 0.74]
          const gx = 18
          const gy = el.text ? 28 : 16
          const gw = w - 32
          const gh = h - gy - 18
          const bw = Math.max(8, gw / bars.length - 8)
          return (
            <g>
              {frame(6)}
              {el.text && (
                <text x={14} y={19} fontFamily={sans} fontSize={11.5} fontWeight={600} fill="var(--color-ink)">
                  {fitText(el.text, w - 28, 11.5, 'sans', 600)}
                </text>
              )}
              <line x1={gx} y1={gy} x2={gx} y2={gy + gh} stroke="var(--color-line)" strokeWidth={1} />
              <line x1={gx} y1={gy + gh} x2={gx + gw} y2={gy + gh} stroke="var(--color-line)" strokeWidth={1} />
              {bars.map((pct, i) => {
                const bh = Math.max(4, pct * (gh - 6))
                return (
                  <rect
                    key={i}
                    x={gx + 6 + i * (gw / bars.length)}
                    y={gy + gh - bh}
                    width={bw}
                    height={bh}
                    rx={2}
                    fill={i === 3 ? 'var(--color-accent)' : 'var(--color-accent-soft)'}
                    stroke="var(--color-accent)"
                    strokeOpacity={i === 3 ? 1 : 0.35}
                    strokeWidth={0.75}
                  />
                )
              })}
            </g>
          )
        }
        case 'list': {
          const items = listOf(el.props.items, ['First item', 'Second item', 'Third item'])
          const rh = Math.min(34, (h - 8) / Math.max(1, items.length))
          return (
            <g>
              {frame(6)}
              {items.map((item, i) => {
                const y = 4 + i * rh
                return (
                  <g key={item + i}>
                    {i > 0 && <line x1={12} y1={y} x2={w - 12} y2={y} stroke="var(--color-line)" strokeWidth={0.75} />}
                    <circle cx={18} cy={y + rh / 2} r={3} fill="var(--color-muted)" fillOpacity={0.5} />
                    <text x={28} y={y + rh / 2 + 4} fontFamily={sans} fontSize={11.5} fill="var(--color-ink)">
                      {fitText(item, w - 42, 11.5)}
                    </text>
                  </g>
                )
              })}
            </g>
          )
        }
        case 'breadcrumb': {
          const items = listOf(el.props.items, ['Home', 'Projects', 'Detail'])
          const label = items.join(' / ')
          return (
            <g>
              <text x={2} y={h / 2 + 4} fontFamily={sans} fontSize={11.5} fill="var(--color-muted)">
                {fitText(label, w - 4, 11.5)}
              </text>
            </g>
          )
        }
        case 'pagination': {
          const pages = ['‹', '1', '2', '3', '…', '9', '›']
          const btnW = Math.min(28, (w - 12) / pages.length)
          return (
            <g>
              {pages.map((p, i) => {
                const active = p === '1'
                const x = i * (btnW + 2)
                return (
                  <g key={p + i}>
                    <rect
                      x={x}
                      y={h / 2 - 12}
                      width={btnW}
                      height={24}
                      rx={4}
                      fill={active ? 'var(--color-accent)' : 'var(--color-panel)'}
                      stroke={active ? 'var(--color-accent)' : 'var(--color-line)'}
                      strokeWidth={1}
                    />
                    <text x={x + btnW / 2} y={h / 2 + 3.5} textAnchor="middle" fontFamily={sans} fontSize={11} fontWeight={active ? 600 : 400} fill={active ? 'var(--color-panel)' : 'var(--color-ink)'}>
                      {p}
                    </text>
                  </g>
                )
              })}
            </g>
          )
        }
        case 'toast':
          return (
            <g>
              {frame(6)}
              <rect x={0} y={6} width={3} height={h - 12} rx={1.5} fill="var(--color-accent)" />
              <circle cx={18} cy={h / 2} r={6} fill="var(--color-accent-soft)" stroke="var(--color-accent)" strokeWidth={1} />
              <path d={`M 15.5,${h / 2} L 17.5,${h / 2 + 2} L 20.8,${h / 2 - 2}`} fill="none" stroke="var(--color-accent)" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
              <text x={32} y={h / 2 + 4} fontFamily={sans} fontSize={11.5} fontWeight={500} fill="var(--color-ink)">
                {fitText(el.text || 'Changes saved', w - 46, 11.5, 'sans', 500)}
              </text>
            </g>
          )
        default:
          return (
            <g>
              {frame(4)}
              <text x={w / 2} y={h / 2 + 4} textAnchor="middle" fontFamily={sans} fontSize={11.5} fill="var(--color-muted)">
                {fitText(el.text || el.kind, w - 16, 11.5)}
              </text>
            </g>
          )
      }
    })()

    return <g opacity={el.style.opacity}>{content}</g>
  },
}
