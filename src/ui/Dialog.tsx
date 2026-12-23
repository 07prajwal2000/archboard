import { useEffect, useRef, type ReactNode } from 'react'

interface DialogProps {
  open: boolean
  onClose: () => void
  label: string
  className?: string
  children: ReactNode
}

/**
 * Native modal <dialog> wrapper with focus return to the previously focused element
 * and click-outside backdrop dismissal.
 */
export function Dialog({ open, onClose, label, className = '', children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open) {
      if (!el.open) {
        prevFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        el.showModal()
      }
    } else if (el.open) {
      el.close()
    }
  }, [open])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const handleClose = () => {
      onClose()
      const prev = prevFocusRef.current
      prevFocusRef.current = null
      if (prev && prev.isConnected) {
        queueMicrotask(() => prev.focus())
      }
    }
    el.addEventListener('close', handleClose)
    return () => el.removeEventListener('close', handleClose)
  }, [onClose])

  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`m-auto bg-panel text-ink border border-line rounded-lg p-0 backdrop:bg-canvas/75 open:flex open:flex-col overflow-hidden ${className}`}
      onClick={(e) => {
        if (e.target === ref.current) {
          ref.current?.close()
        }
      }}
    >
      {open ? children : null}
    </dialog>
  )
}
