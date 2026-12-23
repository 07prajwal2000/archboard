import { expect, test } from 'vitest'
import { fuzzySearch } from '../ui/fuzzy'
import { catalog } from './catalog'

const find = (q: string) => fuzzySearch(catalog, q, (c) => [c.label, c.category, ...c.keywords]).map((r) => r.item.id)

test('search finds the networking items', () => {
  const expected = {
    nat: ['net.nat', 'net.nat6'],
    ipv6: ['net.nat6', 'net.eigw', 'net.subnet-dual', 'net.public-ip', 'net.igw'],
    subnet: ['net.subnet-public', 'net.subnet-private', 'net.subnet-dual'],
    cidr: ['net.vpc-boundary', 'net.subnet-public', 'net.subnet-private', 'net.subnet-dual'],
    firewall: ['net.sg', 'net.nacl', 'sec.waf'],
  }
  for (const [q, ids] of Object.entries(expected)) {
    // Ahead of loose subsequence matches, not merely somewhere in the list.
    const top = find(q).slice(0, 12)
    for (const id of ids) expect(top, `${q}: ${id}`).toContain(id)
  }
})

test('boundaries are frames with their own size and look', () => {
  const made = ['vpc-boundary', 'subnet-public', 'subnet-private', 'subnet-dual'].map((id) => catalog.find((c) => c.id === `net.${id}`)!.create()[0])
  expect(made.map((e) => e.type)).toEqual(['frame', 'frame', 'frame', 'frame'])
  expect(made.map((e) => [e.w, e.h])).toEqual([[960, 560], [420, 280], [420, 280], [420, 280]])
  expect(new Set(made.map((e) => `${e.style?.stroke} ${e.style?.dash}`)).size).toBe(4)
})
