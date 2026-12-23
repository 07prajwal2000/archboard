import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Ban, Plus, Trash2 } from 'lucide-react'
import { beginGesture, cancelGesture, commitGesture } from '../core/store'
import { inferPropNumericMeta, isNumericValue, NumberInput, type MaybeMixed } from './NumberInput'

export { NumberInput, type MaybeMixed }

export function sharedValue<T>(values: T[]): MaybeMixed<T> {
  if (values.length === 0) return 'mixed'
  const first = values[0]
  for (let i = 1; i < values.length; i++) {
    if (values[i] !== first) return 'mixed'
  }
  return first
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="px-3 py-2.5 border-b border-line space-y-2">
      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted">{title}</h3>
      {children}
    </section>
  )
}

export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 min-h-[26px]">
      <span className="text-[11px] text-muted shrink-0 w-16">{label}</span>
      <div className="flex-1 min-w-0 flex items-center gap-1">{children}</div>
    </div>
  )
}

export { NumberInput as ScrubInput } from './NumberInput'

interface GestureSliderProps {
  label: string
  value: MaybeMixed<number>
  min: number
  max: number
  step?: number
  format?: (n: number) => string
  onChange: (next: number) => void
}

/** Range slider that groups a whole drag or key sequence into a single undo step. */
export function GestureSlider({ label, value, min, max, step = 1, format, onChange }: GestureSliderProps) {
  const activeRef = useRef(false)
  const numeric = value === 'mixed' ? (min + max) / 2 : value

  const ensureStart = () => {
    if (!activeRef.current) {
      activeRef.current = true
      beginGesture()
    }
  }
  const finish = () => {
    if (activeRef.current) {
      activeRef.current = false
      commitGesture()
    }
  }

  useEffect(() => () => finish(), [])

  return (
    <div className="flex items-center gap-2 min-w-0 w-full">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={numeric}
        onPointerDown={ensureStart}
        onPointerUp={finish}
        onPointerCancel={() => {
          if (activeRef.current) {
            activeRef.current = false
            cancelGesture()
          }
        }}
        onKeyDown={ensureStart}
        onKeyUp={finish}
        onBlur={finish}
        onChange={(e) => {
          ensureStart()
          onChange(Number(e.target.value))
        }}
        className="flex-1 min-w-0 accent-accent h-1.5 cursor-pointer"
      />
      <span className="text-[11px] font-mono tabular-nums text-muted w-9 text-right shrink-0">
        {value === 'mixed' ? '—' : format ? format(value) : String(value)}
      </span>
    </div>
  )
}

const SWATCH_COLORS = [
  '#1f2937',
  '#64748b',
  '#2f5fe0',
  '#0f766e',
  '#15803d',
  '#b45309',
  '#c93434',
  '#6d28d9',
]

export function ColorControl({
  label,
  value,
  allowNone = true,
  onChange,
}: {
  label: string
  value: MaybeMixed<string>
  allowNone?: boolean
  onChange: (next: string) => void
}) {
  const colorVal = value === 'mixed' || value === 'auto' || value === 'none' ? '#2f5fe0' : value

  return (
    <div className="flex items-center gap-[3px] flex-wrap w-full">
      <button
        type="button"
        onClick={() => onChange('auto')}
        title="Auto (theme foreground)"
        aria-label={`${label}: Auto`}
        aria-pressed={value === 'auto'}
        className={`h-[18px] px-1.5 rounded border text-[10px] font-medium leading-none shrink-0 ${
          value === 'auto' ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-raised text-ink hover:border-muted/60'
        }`}
      >
        Auto
      </button>
      {allowNone && (
        <button
          type="button"
          onClick={() => onChange('none')}
          title="None (transparent)"
          aria-label={`${label}: None`}
          aria-pressed={value === 'none'}
          className={`h-[18px] w-[18px] rounded border flex items-center justify-center shrink-0 ${
            value === 'none' ? 'border-accent bg-accent-soft text-accent' : 'border-line bg-raised text-muted hover:text-ink'
          }`}
        >
          <Ban className="w-3 h-3" />
        </button>
      )}
      {SWATCH_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          aria-label={`${label}: ${c}`}
          aria-pressed={value === c}
          title={c}
          className={`h-[17px] w-[17px] rounded border shrink-0 ${
            value === c ? 'border-accent ring-1 ring-accent' : 'border-line'
          }`}
          style={{ backgroundColor: c }}
        />
      ))}
      <label
        title="Custom color"
        className="h-[18px] w-[18px] rounded border border-line bg-raised flex items-center justify-center cursor-pointer overflow-hidden relative shrink-0"
      >
        <input
          type="color"
          aria-label={`${label}: custom color`}
          value={colorVal}
          onPointerDown={beginGesture}
          onBlur={commitGesture}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 opacity-0 cursor-pointer"
        />
        <span
          className="w-2.5 h-2.5 rounded-xs border border-line"
          style={{
            backgroundColor:
              value === 'auto' ? 'var(--color-ink)' : value === 'none' || value === 'mixed' ? 'transparent' : value,
          }}
        />
      </label>
    </div>
  )
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: MaybeMixed<T>
  options: { value: T; label: ReactNode; title?: string }[]
  onChange: (next: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center bg-raised border border-line rounded p-0.5 gap-0.5 w-full">
      {options.map((opt) => {
        const active = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            title={opt.title}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`flex-1 h-6 px-1.5 rounded text-[11px] font-medium flex items-center justify-center transition-colors ${
              active ? 'bg-panel text-ink border border-line' : 'border border-transparent text-muted hover:text-ink'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

/** Key/value editor for Node and UI wireframe `props`. */
export function PropsEditor({
  propsMap,
  onChange,
}: {
  propsMap: Record<string, string>
  onChange: (next: Record<string, string>) => void
}) {
  const entries = Object.entries(propsMap)
  const [newKey, setNewKey] = useState('')
  const [newVal, setNewVal] = useState('')
  // The text field being typed in stays a text field, even once its content looks like a number.
  const [typingKey, setTypingKey] = useState<string | null>(null)

  const updateKey = (oldKey: string, nextKey: string, val: string) => {
    const k = nextKey.trim()
    if (!k || k === oldKey) return
    const next: Record<string, string> = {}
    for (const [ek, ev] of entries) {
      if (ek === oldKey) next[k] = val
      else next[ek] = ev
    }
    onChange(next)
  }

  const updateVal = (key: string, val: string) => {
    onChange({ ...propsMap, [key]: val })
  }

  const remove = (key: string) => {
    const next = { ...propsMap }
    delete next[key]
    onChange(next)
  }

  const add = () => {
    const k = newKey.trim()
    if (!k) return
    onChange({ ...propsMap, [k]: newVal })
    setNewKey('')
    setNewVal('')
  }

  return (
    <div className="space-y-1.5">
      {entries.map(([k, v]) => {
        const numeric = typingKey !== k && isNumericValue(v)
        const meta = numeric ? inferPropNumericMeta(k, v) : null
        return (
          <div key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_24px] gap-1 items-center">
            <input
              type="text"
              defaultValue={k}
              aria-label={`Property key ${k}`}
              onBlur={(e) => updateKey(k, e.target.value, v)}
              className="h-6 px-1.5 rounded border border-line bg-raised text-[11px] font-mono text-ink outline-none focus:border-accent min-w-0"
            />
            {numeric && meta ? (
              <NumberInput
                compact
                ariaLabel={k}
                value={Number(v)}
                step={meta.step}
                allowDecimal={meta.allowDecimal}
                min={meta.min}
                max={meta.max}
                onChange={(next) => updateVal(k, String(next))}
                onText={(raw) => updateVal(k, raw)}
              />
            ) : (
              <input
                type="text"
                value={v}
                aria-label={`Property value for ${k}`}
                onChange={(e) => updateVal(k, e.target.value)}
                onFocus={() => setTypingKey(k)}
                onBlur={() => setTypingKey(null)}
                className="h-6 px-1.5 rounded border border-line bg-raised text-[11px] text-ink outline-none focus:border-accent min-w-0"
              />
            )}
            <button
              type="button"
              onClick={() => remove(k)}
              aria-label={`Delete property ${k}`}
              className="h-6 w-6 flex items-center justify-center rounded text-muted hover:text-danger hover:bg-raised"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )
      })}
      <div className="grid grid-cols-[1fr_1fr_24px] gap-1 items-center pt-0.5">
        <input
          type="text"
          value={newKey}
          placeholder="key"
          aria-label="New property key"
          onChange={(e) => setNewKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          className="h-6 px-1.5 rounded border border-dashed border-line bg-panel text-[11px] font-mono text-ink placeholder:text-muted outline-none focus:border-accent min-w-0"
        />
        <input
          type="text"
          value={newVal}
          placeholder="value"
          aria-label="New property value"
          onChange={(e) => setNewVal(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          className="h-6 px-1.5 rounded border border-dashed border-line bg-panel text-[11px] text-ink placeholder:text-muted outline-none focus:border-accent min-w-0"
        />
        <button
          type="button"
          onClick={add}
          disabled={!newKey.trim()}
          aria-label="Add property"
          className="h-6 w-6 flex items-center justify-center rounded border border-line bg-raised text-ink hover:bg-accent-soft hover:text-accent disabled:opacity-40"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>
    </div>
  )
}
