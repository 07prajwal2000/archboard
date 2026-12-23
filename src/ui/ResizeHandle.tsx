import { useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { clampPanelWidth, getPanelBounds, LEFT_DEFAULT, RIGHT_DEFAULT, type PanelSide } from './panelLayout'

interface ResizeHandleProps {
  side: PanelSide
  width: number
  otherOpenWidth: number
  panelRef: RefObject<HTMLElement | null>
  onCommit: (nextWidth: number) => void
  label: string
}

/**
 * Accessible vertical separator for resizing side panels.
 * Mutates panel width directly during pointer drag so neither React nor <Canvas /> re-renders per frame.
 */
export function ResizeHandle({
  side,
  width,
  otherOpenWidth,
  panelRef,
  onCommit,
  label,
}: ResizeHandleProps) {
  const dragRef = useRef<{ startX: number; startW: number; currentW: number } | null>(null)
  const sepRef = useRef<HTMLDivElement>(null)

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const bounds = getPanelBounds(side, vw, otherOpenWidth)
  const defaultWidth = side === 'left' ? LEFT_DEFAULT : RIGHT_DEFAULT

  const updateAria = (val: number) => {
    sepRef.current?.setAttribute('aria-valuenow', String(val))
  }

  useEffect(() => {
    updateAria(width)
  }, [width])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const el = panelRef.current
    const startW = el ? el.getBoundingClientRect().width : width
    dragRef.current = { startX: e.clientX, startW, currentW: Math.round(startW) }
    e.currentTarget.setPointerCapture(e.pointerId)
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const delta = side === 'left' ? e.clientX - drag.startX : drag.startX - e.clientX
    const next = clampPanelWidth(side, drag.startW + delta, window.innerWidth, otherOpenWidth)
    drag.currentW = next
    if (panelRef.current) {
      panelRef.current.style.width = `${next}px`
    }
    updateAria(next)
  }

  const finishDrag = (e: PointerEvent<HTMLDivElement>, cancel = false) => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
    if (cancel) {
      if (panelRef.current) panelRef.current.style.width = `${drag.startW}px`
      updateAria(Math.round(drag.startW))
      return
    }
    onCommit(drag.currentW)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 32 : 12
    const vwNow = window.innerWidth
    const curBounds = getPanelBounds(side, vwNow, otherOpenWidth)
    let next: number | null = null

    if (e.key === 'ArrowRight') {
      next = side === 'left' ? width + step : width - step
    } else if (e.key === 'ArrowLeft') {
      next = side === 'left' ? width - step : width + step
    } else if (e.key === 'Home') {
      next = curBounds.min
    } else if (e.key === 'End') {
      next = curBounds.max
    } else if (e.key === 'Enter') {
      next = defaultWidth
    }

    if (next === null) return
    e.preventDefault()
    e.stopPropagation()
    const clamped = clampPanelWidth(side, next, vwNow, otherOpenWidth)
    if (panelRef.current) panelRef.current.style.width = `${clamped}px`
    updateAria(clamped)
    onCommit(clamped)
  }

  const onDoubleClick = () => {
    const clamped = clampPanelWidth(side, defaultWidth, window.innerWidth, otherOpenWidth)
    if (panelRef.current) panelRef.current.style.width = `${clamped}px`
    updateAria(clamped)
    onCommit(clamped)
  }

  return (
    <div
      ref={sepRef}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={bounds.min}
      aria-valuemax={bounds.max}
      aria-valuenow={Math.round(width)}
      title="Drag to resize · Double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finishDrag(e, false)}
      onPointerCancel={(e) => finishDrag(e, true)}
      onKeyDown={onKeyDown}
      onDoubleClick={onDoubleClick}
      className={`max-md:hidden absolute top-0 bottom-0 w-1.5 z-20 cursor-col-resize group focus-visible:outline-2 focus-visible:outline-accent ${
        side === 'left' ? '-right-[3px]' : '-left-[3px]'
      }`}
    >
      <div className="w-px h-full mx-auto bg-transparent group-hover:bg-accent/70 group-focus-visible:bg-accent transition-colors" />
    </div>
  )
}
