import { copyAs, exportAs, type ImageFormat, type ImageScale } from '../io'
import { showNotice } from './actions'

export type { ImageFormat, ImageScale }

export function canCopyJpeg(): boolean {
  if (typeof ClipboardItem === 'undefined') return false
  const ci = ClipboardItem as unknown as { supports?: (type: string) => boolean }
  return Boolean(ci.supports?.('image/jpeg'))
}

/** Calls io.copyAs directly, preserving synchronous user-gesture context for Safari/Chrome clipboard promises. */
export async function runCopyAs(format: ImageFormat, scale: ImageScale = 3): Promise<void> {
  try {
    await copyAs(format, scale)
  } catch (err) {
    showNotice(err instanceof Error ? err.message : `Failed to copy as ${format.toUpperCase()}`)
  }
}

export async function runExportAs(format: ImageFormat, scale: ImageScale = 3): Promise<void> {
  try {
    await exportAs(format, scale)
  } catch (err) {
    showNotice(err instanceof Error ? err.message : `Failed to export as ${format.toUpperCase()}`)
  }
}
