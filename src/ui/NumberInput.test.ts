import { describe, expect, test } from 'vitest'
import { clampNumber, computeStepDelta, inferPropNumericMeta, isNumericValue } from './NumberInput'

describe('NumberInput helpers', () => {
  test('computeStepDelta respects Shift (10x) and Alt (0.1x)', () => {
    expect(computeStepDelta(1, 1)).toBe(1)
    expect(computeStepDelta(-1, 1)).toBe(-1)
    expect(computeStepDelta(1, 1, { shiftKey: true })).toBe(10)
    expect(computeStepDelta(-1, 1, { altKey: true })).toBe(-0.1)
    expect(computeStepDelta(1, 0.1)).toBe(0.1)
    expect(computeStepDelta(1, 0.1, { shiftKey: true })).toBe(1)
    expect(computeStepDelta(1, 0.1, { altKey: true })).toBe(0.01)
    expect(computeStepDelta(1, 1, { altKey: true, allowDecimal: false })).toBe(1)
  })

  test('clampNumber enforces min/max and avoids float drift', () => {
    expect(clampNumber(0.1 + 0.2)).toBe(0.3)
    expect(clampNumber(-5, 0, 2)).toBe(0)
    expect(clampNumber(9, 0, 2)).toBe(2)
    expect(clampNumber(1.2, 0, 2)).toBe(1.2)
  })

  test('isNumericValue detects plain integers and decimals only', () => {
    expect(isNumericValue('0.7')).toBe(true)
    expect(isNumericValue('42')).toBe(true)
    expect(isNumericValue('-3.5')).toBe(true)
    expect(isNumericValue('gpt-4o')).toBe(false)
    expect(isNumericValue('10ms')).toBe(false)
    expect(isNumericValue('')).toBe(false)
  })

  test('inferPropNumericMeta picks sensible steps for common AI/infra props', () => {
    expect(inferPropNumericMeta('temperature', '0.7')).toMatchObject({ step: 0.1, min: 0, max: 2 })
    expect(inferPropNumericMeta('top_p', '0.9')).toMatchObject({ step: 0.1, min: 0, max: 1 })
    expect(inferPropNumericMeta('max_tokens', '2048')).toMatchObject({ step: 1, allowDecimal: false, min: 0 })
    expect(inferPropNumericMeta('custom_ratio', '0.5')).toMatchObject({ step: 0.1, allowDecimal: true })
    expect(inferPropNumericMeta('retries', '3')).toMatchObject({ step: 1, allowDecimal: false, min: 0 })
  })
})
