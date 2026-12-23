export const iconButton = 'h-6 w-6 shrink-0 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised disabled:opacity-40'
export const button = 'h-6 px-2 shrink-0 rounded border border-line text-[11px] font-medium text-ink hover:bg-raised disabled:opacity-40'
export const primary = 'h-6 px-2 shrink-0 rounded border border-accent bg-accent text-panel text-[11px] font-medium hover:opacity-90 disabled:opacity-40'
export const field = 'w-full min-w-0 h-7 px-2 rounded border border-line bg-raised text-[12px] text-ink outline-none focus:border-accent'
export const focusCanvas = () => document.querySelector<HTMLElement>('[data-canvas]')?.focus()
