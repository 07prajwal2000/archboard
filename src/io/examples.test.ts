import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { parseDoc } from './format'

const dir = new URL('../../examples/', import.meta.url)

describe('examples', () => {
  test.each(readdirSync(dir).filter((f) => f.endsWith('.json')))('%s loads whole', (file) => {
    const raw = JSON.parse(readFileSync(new URL(file, dir), 'utf8'))
    const doc = parseDoc(raw)
    expect(doc.elements.map((e) => e.id)).toEqual(raw.elements.map((e: { id: string }) => e.id))
    expect(doc.files).toEqual(raw.files)
  })
})
