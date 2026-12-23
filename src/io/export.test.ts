import { describe, expect, test } from 'vitest'
import {
  DEFAULT_IMAGE_SCALE,
  JPG_QUALITY,
  MAX_CANVAS_AREA,
  MAX_CANVAS_SIDE,
  computeSafeRasterSize,
  scaleSvgDimensions,
} from './export'
import { ioActions } from './index'

describe('export helpers', () => {
  test('defaults to 3x scale and 0.95 JPG quality', () => {
    expect(DEFAULT_IMAGE_SCALE).toBe(3)
    expect(JPG_QUALITY).toBe(0.95)
  })

  test('computeSafeRasterSize preserves 3x normally and clamps huge canvases', () => {
    expect(computeSafeRasterSize(400, 200, 3)).toEqual({
      targetW: 1200,
      targetH: 600,
      effectiveScale: 3,
      clamped: false,
    })

    const wide = computeSafeRasterSize(10_000, 500, 3)
    expect(wide.clamped).toBe(true)
    expect(wide.targetW).toBeLessThanOrEqual(MAX_CANVAS_SIDE)
    expect(wide.effectiveScale).toBeCloseTo(MAX_CANVAS_SIDE / 10_000, 3)

    const hugeArea = computeSafeRasterSize(8_000, 8_000, 3)
    expect(hugeArea.clamped).toBe(true)
    expect(hugeArea.targetW * hugeArea.targetH).toBeLessThanOrEqual(MAX_CANVAS_AREA + 20_000)
  })

  test('scaleSvgDimensions rewrites root width/height without touching viewBox or children', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100"><rect width="200" height="100"/></svg>'
    const scaled = scaleSvgDimensions(svg, 600, 300)
    expect(scaled).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300" viewBox="0 0 200 100">')
    expect(scaled).toContain('<rect width="200" height="100"/>')

    const missing = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 40"></svg>'
    expect(scaleSvgDimensions(missing, 150, 120)).toContain('width="150" height="120"')
  })

  test('ioActions exposes one Copy as and one Export as per format with mod+shift+c for PNG', () => {
    const ids = ioActions.map((a) => a.id)
    expect(ids).toContain('file.copyPng')
    expect(ids).toContain('file.copyJpg')
    expect(ids).toContain('file.copySvg')
    expect(ids).toContain('file.exportPng')
    expect(ids).toContain('file.exportJpg')
    expect(ids).toContain('file.exportSvg')
    expect(ids).not.toContain('file.exportPng1x')
    expect(ids).not.toContain('file.exportPng2x')
    expect(ids).not.toContain('file.exportPng3x')
    expect(ioActions.find((a) => a.id === 'file.copyPng')?.keys).toEqual(['mod+shift+c'])
    expect(ioActions.find((a) => a.id === 'file.reconnect')?.enabled?.()).toBe(false)
    expect(ioActions.find((a) => a.id === 'file.copyPng')?.enabled?.()).toBe(false)
    expect(ioActions.find((a) => a.id === 'file.exportSvg')?.enabled?.()).toBe(false)
  })
})
