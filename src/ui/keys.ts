import { useEffect, useRef } from 'react'
import type { Action } from '../core/contracts'

export interface KeyEventLike {
  key: string
  code?: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
  target?: EventTarget | null
}

export interface ParsedKey {
  key: string
  mod: boolean
  ctrl: boolean
  meta: boolean
  shift: boolean
  alt: boolean
}

const KEY_ALIASES: Record<string, string> = {
  esc: 'escape',
  del: 'delete',
  bs: 'backspace',
  return: 'enter',
  space: ' ',
  spacebar: ' ',
  plus: '+',
  minus: '-',
  up: 'arrowup',
  down: 'arrowdown',
  left: 'arrowleft',
  right: 'arrowright',
}

/** Characters whose natural keyboard input requires Shift on standard US layouts. */
const SHIFT_GLYPHS = new Set(['?', '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '_', '+', '{', '}', '|', ':', '"', '<', '>', '~'])

/** Mod shortcuts that belong to native text editing inside inputs/textareas. */
const NATIVE_INPUT_MOD_KEYS = new Set(['a', 'c', 'x', 'v', 'z', 'y'])

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  const platform = navigator.platform || ''
  return /mac|iphone|ipad|ipod/i.test(platform)
}

export function normalizeKeyName(raw: string): string {
  const lower = raw.toLowerCase()
  return KEY_ALIASES[lower] ?? lower
}

export function parseKey(spec: string): ParsedKey {
  const parsed: ParsedKey = { key: '', mod: false, ctrl: false, meta: false, shift: false, alt: false }
  const trimmed = spec.trim()
  if (!trimmed) return parsed

  // Handle literal '+' key such as '+' or 'mod++'.
  if (trimmed === '+') {
    parsed.key = '+'
    return parsed
  }

  const parts: string[] = []
  let cur = ''
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]
    if (ch === '+') {
      if (i === trimmed.length - 1 && cur === '') {
        parts.push('+')
      } else if (cur === '' && i > 0) {
        parts.push('+')
      } else {
        parts.push(cur)
        cur = ''
      }
    } else {
      cur += ch
    }
  }
  if (cur) parts.push(cur)

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].trim().toLowerCase()
    const isLast = i === parts.length - 1
    if (!isLast && (p === 'mod' || p === 'cmdorctrl')) parsed.mod = true
    else if (!isLast && (p === 'ctrl' || p === 'control')) parsed.ctrl = true
    else if (!isLast && (p === 'meta' || p === 'cmd' || p === 'command')) parsed.meta = true
    else if (!isLast && p === 'shift') parsed.shift = true
    else if (!isLast && (p === 'alt' || p === 'option' || p === 'opt')) parsed.alt = true
    else parsed.key = normalizeKeyName(p)
  }

  return parsed
}

/** Maps key names to KeyboardEvent.code values so shifted digits/punctuation (e.g. shift+1, mod+shift+]) match reliably. */
const KEY_TO_CODE: Record<string, string> = {
  '0': 'Digit0', '1': 'Digit1', '2': 'Digit2', '3': 'Digit3', '4': 'Digit4',
  '5': 'Digit5', '6': 'Digit6', '7': 'Digit7', '8': 'Digit8', '9': 'Digit9',
  '[': 'BracketLeft', ']': 'BracketRight', '\\': 'Backslash',
  '-': 'Minus', '=': 'Equal', ';': 'Semicolon', "'": 'Quote',
  ',': 'Comma', '.': 'Period', '/': 'Slash', '`': 'Backquote',
}

export function matchKey(spec: string, event: KeyEventLike, isMac = isMacPlatform()): boolean {
  const p = parseKey(spec)
  if (!p.key) return false

  const eventKey = normalizeKeyName(event.key)
  const expectedCode = p.shift ? KEY_TO_CODE[p.key] : undefined
  const keyMatches = eventKey === p.key || (expectedCode !== undefined && event.code === expectedCode)
  if (!keyMatches) return false

  const needCtrl = p.ctrl || (p.mod && !isMac)
  const needMeta = p.meta || (p.mod && isMac)

  if (event.ctrlKey !== needCtrl) return false
  if (event.metaKey !== needMeta) return false
  if (event.altKey !== p.alt) return false

  // Allow Shift implicitly for shifted punctuation glyphs like '?' or '+' when Shift wasn't specified.
  if (!p.shift && SHIFT_GLYPHS.has(p.key)) return true
  return event.shiftKey === p.shift
}

const NON_TEXT_INPUT_TYPES = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'image'])

export function isTypingTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') return false
  const el = target as { tagName?: string; type?: string; isContentEditable?: boolean }
  const tag = el.tagName?.toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const type = (el.type ?? 'text').toLowerCase()
    return !NON_TEXT_INPUT_TYPES.has(type)
  }
  return Boolean(el.isContentEditable)
}

/**
 * While typing in a text field, ignore single keys and native editing combos (mod+z/c/v/x/a/y).
 * Allow app-level mod shortcuts like mod+k, mod+s, mod+o, etc.
 */
export function isAllowedWhileTyping(spec: string): boolean {
  const p = parseKey(spec)
  if (!p.mod && !p.ctrl && !p.meta) return false
  if (NATIVE_INPUT_MOD_KEYS.has(p.key) && !p.alt) return false
  return true
}

export function findMatchingAction(
  actions: Action[],
  event: KeyEventLike,
  opts: { isMac?: boolean; typing?: boolean } = {},
): Action | null {
  const isMac = opts.isMac ?? isMacPlatform()
  const typing = opts.typing ?? isTypingTarget(event.target)

  for (const action of actions) {
    if (!action.keys?.length) continue
    if (action.enabled && !action.enabled()) continue
    for (const spec of action.keys) {
      if (typing && !isAllowedWhileTyping(spec)) continue
      if (matchKey(spec, event, isMac)) return action
    }
  }
  return null
}

const DISPLAY_KEYS: Record<string, string> = {
  escape: 'Esc',
  delete: 'Del',
  backspace: '⌫',
  enter: '↵',
  ' ': 'Space',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
}

export function formatKey(spec: string, isMac = isMacPlatform()): string {
  const p = parseKey(spec)
  const parts: string[] = []
  if (p.mod) parts.push(isMac ? '⌘' : 'Ctrl')
  if (p.ctrl) parts.push(isMac ? '⌃' : 'Ctrl')
  if (p.alt) parts.push(isMac ? '⌥' : 'Alt')
  if (p.shift) parts.push(isMac ? '⇧' : 'Shift')
  const keyLabel = DISPLAY_KEYS[p.key] ?? (p.key.length === 1 ? p.key.toUpperCase() : p.key.charAt(0).toUpperCase() + p.key.slice(1))
  parts.push(keyLabel)
  return isMac ? parts.join('') : parts.join('+')
}

/** Single window keydown handler over the merged action list. */
export function useKeyHandler(getActions: () => Action[]) {
  const ref = useRef(getActions)
  ref.current = getActions

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Never intercept keys while a native modal dialog is open, except mod+k to toggle the palette.
      const openDialog = document.querySelector('dialog[open]')
      if (openDialog) {
        if (!matchKey('mod+k', event)) return
      }

      const action = findMatchingAction(ref.current(), event)
      if (!action) return
      event.preventDefault()
      action.run()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
