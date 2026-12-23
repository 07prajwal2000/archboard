import { describe, expect, test } from 'vitest'
import { fuzzyMatch, fuzzySearch } from './fuzzy'

describe('fuzzyMatch', () => {
  test('empty query matches with score 0', () => {
    expect(fuzzyMatch('', 'anything')).toEqual({ score: 0, indices: [] })
    expect(fuzzyMatch('   ', 'anything')).toEqual({ score: 0, indices: [] })
  })

  test('non-subsequence returns null', () => {
    expect(fuzzyMatch('xyz', 'postgres')).toBeNull()
    expect(fuzzyMatch('ab', 'a')).toBeNull()
  })

  test('exact > prefix > word boundary > substring > subsequence', () => {
    const exact = fuzzyMatch('api', 'api')!.score
    const prefix = fuzzyMatch('api', 'api gateway')!.score
    const boundary = fuzzyMatch('api', 'rest api')!.score
    const inner = fuzzyMatch('api', 'graphite')!.score
    const subseq = fuzzyMatch('api', 'application interface')!.score

    expect(exact).toBeGreaterThan(prefix)
    expect(prefix).toBeGreaterThan(boundary)
    expect(boundary).toBeGreaterThan(inner)
    expect(boundary).toBeGreaterThan(subseq)
  })

  test('prefers shorter targets for equal prefixes', () => {
    const short = fuzzyMatch('db', 'db')!.score
    const med = fuzzyMatch('db', 'db node')!.score
    const long = fuzzyMatch('db', 'db cluster replication node')!.score
    expect(short).toBeGreaterThan(med)
    expect(med).toBeGreaterThan(long)
  })

  test('matches camelCase and acronym boundaries', () => {
    const m = fuzzyMatch('lg', 'loadGenerator')
    expect(m).not.toBeNull()
    expect(m!.indices).toEqual([0, 4])
  })
})

describe('fuzzySearch', () => {
  const items = [
    { label: 'PostgreSQL', category: 'Data', keywords: ['db', 'sql', 'relational'] },
    { label: 'Redis Cache', category: 'Data', keywords: ['kv', 'memory', 'cache'] },
    { label: 'API Gateway', category: 'Network', keywords: ['http', 'rest', 'proxy'] },
    { label: 'LLM Agent', category: 'AI', keywords: ['model', 'gpt', 'prompt'] },
    { label: 'Prompt Template', category: 'AI', keywords: ['llm', 'system'] },
    { label: 'GraphQL API', category: 'Network', keywords: ['schema', 'query'] },
  ]

  test('ranks primary label matches above keyword matches', () => {
    const res = fuzzySearch(items, 'api', (i) => [i.label, i.category, ...i.keywords])
    expect(res.map((r) => r.item.label)).toEqual(['API Gateway', 'GraphQL API'])
  })

  test('ranks exact/prefix label match above secondary keyword match', () => {
    const res = fuzzySearch(items, 'llm', (i) => [i.label, i.category, ...i.keywords])
    expect(res[0].item.label).toBe('LLM Agent')
    expect(res[1].item.label).toBe('Prompt Template')
  })

  test('supports multi-token queries across fields', () => {
    const res = fuzzySearch(items, 'data sql', (i) => [i.label, i.category, ...i.keywords])
    expect(res.map((r) => r.item.label)).toEqual(['PostgreSQL'])
  })

  test('preserves order for empty query', () => {
    const res = fuzzySearch(items, '', (i) => [i.label])
    expect(res.map((r) => r.item.label)).toEqual(items.map((i) => i.label))
  })
})
