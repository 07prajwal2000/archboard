import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { beginGesture, cancelGesture, commitGesture } from '../core/store'

export type MaybeMixed<T> = T | 'mixed'

export function roundPrecision(n: number): number {
  return Math.round(n * 1000) / 1000
}

export function clampNumber(n: number, min?: number, max?: number): number {
  let out = n
  if (min !== undefined) out = Math.max(min, out)
  if (max !== undefined) out = Math.min(max, out)
  return roundPrecision(out)
}

export function computeStepDelta(
  dir: 1 | -1,
  baseStep: number,
  opts: { shiftKey?: boolean; altKey?: boolean; allowDecimal?: boolean } = {},
): number {
  const { shiftKey = false, altKey = false, allowDecimal = true } = opts
  if (shiftKey) return roundPrecision(dir * baseStep * 10)
  if (altKey && allowDecimal) {
    const fine = baseStep < 1 ? baseStep * 0.1 : 0.1
    return roundPrecision(dir * Math.max(0.01, fine))
  }
  return roundPrecision(dir * baseStep)
}

const NUMERIC_RE = /^-?\d+(?:\.\d+)?$/

export function isNumericValue(raw: string): boolean {
  return NUMERIC_RE.test(raw.trim())
}

export interface PropNumericMeta {
  step: number
  allowDecimal: boolean
  min?: number
  max?: number
}

const DECIMAL_PROP_RE = /^(temp|temperature|top_?p|frequency_?penalty|presence_?penalty|opacity|alpha|ratio|weight|score|threshold)$/i
const INT_PROP_RE = /^(port|tokens|max_?tokens|replicas|count|limit|retries|timeout|ttl|size|workers|concurrency|min|max|k|top_?k|chunk_?size|overlap|dim|dimensions)$/i

/** Infers sensible step/min/max metadata for numeric node/UI wireframe props. */
export function inferPropNumericMeta(key: string, value: string): PropNumericMeta {
  const k = key.trim()
  if (/^temperature$/i.test(k)) return { step: 0.1, allowDecimal: true, min: 0, max: 2 }
  if (/^top_?p$|^opacity$|^alpha$/i.test(k)) return { step: 0.1, allowDecimal: true, min: 0, max: 1 }
  if (DECIMAL_PROP_RE.test(k)) return { step: 0.1, allowDecimal: true, min: 0 }
  if (INT_PROP_RE.test(k)) return { step: 1, allowDecimal: false, min: 0 }
  if (value.includes('.')) return { step: 0.1, allowDecimal: true }
  return { step: 1, allowDecimal: true }
}

const HOLD_INITIAL_DELAY_MS = 380
const HOLD_START_INTERVAL_MS = 140
const HOLD_MIN_INTERVAL_MS = 35
const HOLD_ACCEL_FACTOR = 0.85

export interface NumberInputProps {
  /** Short left label (e.g. 'X', 'Y', '∠', 'px'). Enables drag-to-scrub when provided. */
  label?: string
  /** Accessible name for the input and stepper buttons. */
  ariaLabel?: string
  value: MaybeMixed<number>
  onChange: (next: number) => void
  /**
   * Optional relative-step handler used for mixed multi-selections so each element
   * steps from its own value instead of collapsing to a shared number.
   */
  onStep?: (delta: number, clamp: (n: number) => number) => void
  step?: number
  allowDecimal?: boolean
  min?: number
  max?: number
  suffix?: string
  compact?: boolean
  /** Receives typed text that is not a number, for fields that may become free text. */
  onText?: (raw: string) => void
}

/**
 * Shared numeric input with quiet, space-reserving up/down steppers, hold-to-repeat acceleration,
 * Shift (10x) / Alt (0.1x) modifiers, arrow-key stepping, drag-to-scrub, and single-undo gestures.
 */
export function NumberInput({
  label,
  ariaLabel,
  value,
  onChange,
  onStep,
  step = 1,
  allowDecimal = true,
  min,
  max,
  suffix,
  compact = false,
  onText,
}: NumberInputProps) {
  // null unless the user has typed: focusing and leaving a field must not rewrite its value.
  const [draft, setDraftState] = useState<string | null>(null)
  const draftRef = useRef<string | null>(null)
  const setDraft = (next: string | null) => {
    draftRef.current = next
    setDraftState(next)
  }

  const valueRef = useRef(value)
  valueRef.current = value
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onStepRef = useRef(onStep)
  onStepRef.current = onStep

  const dragRef = useRef<{ startX: number; lastSteps: number; startVal: number } | null>(null)
  const repeatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdingRef = useRef(false)
  const keyGestureRef = useRef(false)

  const name = ariaLabel ?? label ?? 'value'
  const clamp = (n: number) => clampNumber(allowDecimal ? n : Math.round(n), min, max)

  /** Commits typed text, if any, and returns the number it produced. */
  const flush = (): number | undefined => {
    const raw = draftRef.current
    if (raw === null) return
    setDraft(null)
    if (onText && !isNumericValue(raw)) {
      onText(raw)
      return
    }
    const parsed = Number.parseFloat(raw)
    if (!Number.isFinite(parsed)) return
    const next = clamp(parsed)
    onChangeRef.current(next)
    return next
  }

  const applyDelta = (dir: 1 | -1, mods: { shiftKey?: boolean; altKey?: boolean }) => {
    const delta = computeStepDelta(dir, step, {
      shiftKey: mods.shiftKey,
      altKey: mods.altKey,
      allowDecimal,
    })
    // A just-typed number is the base: the per-element handler has not re-rendered with it yet.
    const typed = flush()
    if (typed === undefined && onStepRef.current) {
      onStepRef.current(delta, clamp)
      return
    }
    const base = typed ?? (valueRef.current === 'mixed' ? 0 : valueRef.current)
    onChangeRef.current(clamp(base + delta))
  }

  const clearRepeat = () => {
    if (repeatTimerRef.current) {
      clearTimeout(repeatTimerRef.current)
      repeatTimerRef.current = null
    }
  }

  const stopHold = () => {
    clearRepeat()
    if (holdingRef.current) {
      holdingRef.current = false
      commitGesture()
    }
  }

  useEffect(() => {
    return () => {
      clearRepeat()
      if (holdingRef.current) {
        holdingRef.current = false
        commitGesture()
      }
      if (keyGestureRef.current) {
        keyGestureRef.current = false
        commitGesture()
      }
    }
  }, [])

  const startHold = (e: PointerEvent<HTMLButtonElement>, dir: 1 | -1) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    holdingRef.current = true
    beginGesture()

    const mods = { shiftKey: e.shiftKey, altKey: e.altKey }
    applyDelta(dir, mods)

    let interval = HOLD_START_INTERVAL_MS
    const tick = () => {
      if (!holdingRef.current) return
      applyDelta(dir, mods)
      interval = Math.max(HOLD_MIN_INTERVAL_MS, Math.round(interval * HOLD_ACCEL_FACTOR))
      repeatTimerRef.current = setTimeout(tick, interval)
    }
    repeatTimerRef.current = setTimeout(tick, HOLD_INITIAL_DELAY_MS)
  }

  const endHold = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    stopHold()
  }

  const startScrub = (e: PointerEvent<HTMLSpanElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const typed = draftRef.current === null ? undefined : Number.parseFloat(draftRef.current)
    const base = Number.isFinite(typed) ? (typed as number) : value === 'mixed' ? 0 : value
    setDraft(null)
    dragRef.current = { startX: e.clientX, lastSteps: 0, startVal: base }
    e.currentTarget.setPointerCapture(e.pointerId)
    beginGesture()
  }

  const moveScrub = (e: PointerEvent<HTMLSpanElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const steps = Math.round((e.clientX - drag.startX) / 2)
    if (steps === drag.lastSteps) return
    const stepDiff = steps - drag.lastSteps
    drag.lastSteps = steps

    const mult = e.shiftKey ? 10 : e.altKey && allowDecimal ? (step < 1 ? 0.1 : 0.1 / step) : 1
    if (onStepRef.current) {
      const delta = roundPrecision(stepDiff * step * mult)
      onStepRef.current(delta, clamp)
    } else {
      onChangeRef.current(clamp(drag.startVal + steps * step * mult))
    }
  }

  const endScrub = (e: PointerEvent<HTMLSpanElement>) => {
    if (!dragRef.current) return
    dragRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    commitGesture()
  }

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      if (!keyGestureRef.current) {
        keyGestureRef.current = true
        beginGesture()
      }
      const dir: 1 | -1 = e.key === 'ArrowUp' ? 1 : -1
      applyDelta(dir, { shiftKey: e.shiftKey, altKey: e.altKey })
      return
    }
    if (e.key === 'Enter') {
      e.currentTarget.blur()
    } else if (e.key === 'Escape') {
      setDraft(null)
      if (keyGestureRef.current) {
        keyGestureRef.current = false
        cancelGesture()
      }
      e.currentTarget.blur()
    }
  }

  const onInputKeyUp = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && keyGestureRef.current) {
      keyGestureRef.current = false
      commitGesture()
    }
  }

  const display = value === 'mixed' ? '' : String(roundPrecision(value))

  return (
    <div
      className={`group w-full flex items-center rounded border border-line bg-raised pl-1.5 pr-0.5 gap-0.5 min-w-0 focus-within:border-accent ${
        compact ? 'h-6' : 'h-7'
      }`}
    >
      {label && (
        <span
          onPointerDown={startScrub}
          onPointerMove={moveScrub}
          onPointerUp={endScrub}
          onPointerCancel={endScrub}
          title="Drag horizontally to scrub"
          className="text-[10px] font-mono text-muted cursor-ew-resize select-none px-0.5 shrink-0"
        >
          {label}
        </span>
      )}
      <input
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel ?? label}
        value={draft ?? display}
        placeholder={value === 'mixed' ? 'Mixed' : undefined}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (keyGestureRef.current) {
            keyGestureRef.current = false
            commitGesture()
          }
          flush()
        }}
        onKeyDown={onInputKeyDown}
        onKeyUp={onInputKeyUp}
        className="w-full min-w-0 bg-transparent text-[11px] font-mono tabular-nums text-ink outline-none placeholder:text-muted placeholder:font-sans"
      />
      {suffix && value !== 'mixed' && <span className="text-[10px] text-muted shrink-0 pr-0.5">{suffix}</span>}
      <div className="w-[18px] shrink-0 flex flex-col self-stretch my-px border-l border-transparent group-hover:border-line group-focus-within:border-line opacity-30 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Increase ${name}`}
          onPointerDown={(e) => startHold(e, 1)}
          onPointerUp={endHold}
          onPointerCancel={endHold}
          className="flex-1 flex items-center justify-center rounded-t-[2px] text-muted hover:text-ink hover:bg-panel active:bg-accent-soft active:text-accent select-none"
        >
          <ChevronUp className="w-2.5 h-2.5" strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Decrease ${name}`}
          onPointerDown={(e) => startHold(e, -1)}
          onPointerUp={endHold}
          onPointerCancel={endHold}
          className="flex-1 flex items-center justify-center rounded-b-[2px] text-muted hover:text-ink hover:bg-panel active:bg-accent-soft active:text-accent select-none"
        >
          <ChevronDown className="w-2.5 h-2.5" strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
