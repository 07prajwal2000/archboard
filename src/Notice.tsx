import type { HTMLAttributes } from 'react'

/** The box of a notice. Outside `ui`, so that Home can show one without loading the editor. */
export function Notice({ danger, className, ...props }: HTMLAttributes<HTMLDivElement> & { danger?: boolean }) {
  return (
    <div
      {...props}
      className={`bg-panel border rounded-md px-3 py-2 text-[12px] text-ink flex items-center gap-2 ${danger ? 'border-danger/50' : 'border-line'} ${className ?? ''}`}
    />
  )
}
