import { describe, expect, test, vi } from 'vitest'
import type { Action } from '../core/contracts'
import { findMatchingAction, formatKey, isAllowedWhileTyping, isTypingTarget, matchKey, parseKey, type KeyEventLike } from './keys'

const ev = (key: string, mods: Partial<KeyEventLike> = {}): KeyEventLike => ({
  key,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
})

describe('parseKey & matchKey', () => {
  test('parses mod shortcuts per platform', () => {
    expect(matchKey('mod+k', ev('k', { ctrlKey: true }), false)).toBe(true)
    expect(matchKey('mod+k', ev('k', { metaKey: true }), false)).toBe(false)
    expect(matchKey('mod+k', ev('k', { metaKey: true }), true)).toBe(true)
    expect(matchKey('mod+k', ev('k', { ctrlKey: true }), true)).toBe(false)
  })

  test('matches shift+f10 and mod+shift+z case-insensitively', () => {
    expect(matchKey('shift+f10', ev('F10', { shiftKey: true }), false)).toBe(true)
    expect(matchKey('shift+f10', ev('F10'), false)).toBe(false)
    expect(matchKey('mod+shift+z', ev('Z', { ctrlKey: true, shiftKey: true }), false)).toBe(true)
    expect(matchKey('mod+shift+z', ev('z', { ctrlKey: true }), false)).toBe(false)
  })

  test('matches shifted digits and punctuation via event.code', () => {
    expect(matchKey('shift+1', ev('!', { code: 'Digit1', shiftKey: true }), false)).toBe(true)
    expect(matchKey('shift+2', ev('@', { code: 'Digit2', shiftKey: true }), false)).toBe(true)
    expect(matchKey('mod+shift+]', ev('}', { code: 'BracketRight', ctrlKey: true, shiftKey: true }), false)).toBe(true)
    expect(matchKey('mod+shift+[', ev('{', { code: 'BracketLeft', ctrlKey: true, shiftKey: true }), false)).toBe(true)
    expect(matchKey('shift+1', ev('1', { code: 'Digit1', shiftKey: false }), false)).toBe(false)
  })

  test('matches shifted glyphs like ? and +', () => {
    expect(matchKey('?', ev('?', { shiftKey: true }), false)).toBe(true)
    expect(matchKey('?', ev('?'), false)).toBe(true)
    expect(matchKey('mod++', ev('+', { ctrlKey: true, shiftKey: true }), false)).toBe(true)
    expect(parseKey('mod++')).toMatchObject({ mod: true, key: '+' })
  })

  test('matches single keys and rejects extra modifiers', () => {
    expect(matchKey('v', ev('v'), false)).toBe(true)
    expect(matchKey('v', ev('V'), false)).toBe(true)
    expect(matchKey('v', ev('v', { ctrlKey: true }), false)).toBe(false)
    expect(matchKey('v', ev('v', { altKey: true }), false)).toBe(false)
    expect(matchKey('/', ev('/'), false)).toBe(true)
  })
})

describe('typing targets', () => {
  test('detects text inputs, textareas, selects, and contenteditable', () => {
    expect(isTypingTarget({ tagName: 'INPUT', type: 'text' } as unknown as EventTarget)).toBe(true)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'search' } as unknown as EventTarget)).toBe(true)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' } as unknown as EventTarget)).toBe(false)
    expect(isTypingTarget({ tagName: 'INPUT', type: 'button' } as unknown as EventTarget)).toBe(false)
    expect(isTypingTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true)
    expect(isTypingTarget({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true)
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true)
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: false } as unknown as EventTarget)).toBe(false)
  })

  test('blocks native editing mod combos and plain keys while typing', () => {
    expect(isAllowedWhileTyping('v')).toBe(false)
    expect(isAllowedWhileTyping('?')).toBe(false)
    expect(isAllowedWhileTyping('mod+z')).toBe(false)
    expect(isAllowedWhileTyping('mod+shift+z')).toBe(false)
    expect(isAllowedWhileTyping('mod+c')).toBe(false)
    expect(isAllowedWhileTyping('mod+k')).toBe(true)
    expect(isAllowedWhileTyping('mod+s')).toBe(true)
  })
})

describe('findMatchingAction', () => {
  test('skips disabled actions and returns first enabled match', () => {
    const first = vi.fn()
    const second = vi.fn()
    const actions: Action[] = [
      { id: 'a', label: 'A', group: 'Edit', keys: ['mod+d'], enabled: () => false, run: first },
      { id: 'b', label: 'B', group: 'Edit', keys: ['mod+d'], enabled: () => true, run: second },
    ]
    const matched = findMatchingAction(actions, ev('d', { ctrlKey: true }), { isMac: false, typing: false })
    expect(matched?.id).toBe('b')
  })

  test('ignores single keys while typing but matches mod+k', () => {
    const actions: Action[] = [
      { id: 'rect', label: 'Rectangle', group: 'Tools', keys: ['r'], run: vi.fn() },
      { id: 'palette', label: 'Command Palette', group: 'View', keys: ['mod+k'], run: vi.fn() },
    ]
    expect(findMatchingAction(actions, ev('r'), { isMac: false, typing: true })).toBeNull()
    expect(findMatchingAction(actions, ev('k', { ctrlKey: true }), { isMac: false, typing: true })?.id).toBe('palette')
  })
})

describe('formatKey', () => {
  test('formats keys for mac and non-mac platforms', () => {
    expect(formatKey('mod+k', true)).toBe('⌘K')
    expect(formatKey('mod+k', false)).toBe('Ctrl+K')
    expect(formatKey('shift+f10', true)).toBe('⇧F10')
    expect(formatKey('shift+f10', false)).toBe('Shift+F10')
    expect(formatKey('delete', false)).toBe('Del')
  })
})
