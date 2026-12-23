/** Shared types and safety limits for SQL and OpenAPI interchange. */
import type { ElementInput } from '../core/commands'

export interface Warning {
  line?: number
  message: string
}

export interface ImportResult {
  elements: ElementInput[]
  warnings: Warning[]
}

/** Hard cap on untrusted import text (2 MiB). */
export const MAX_INPUT_BYTES = 2 * 1024 * 1024

export const utf8Bytes = (text: string): number =>
  typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(text).byteLength : text.length * 2

export const makeId = (prefix: string, index: number): string => `${prefix}_${index}`
