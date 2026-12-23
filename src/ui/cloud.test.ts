import { describe, expect, it } from 'vitest'
import { withLoadRows } from './cloud'

const rows = [
  { id: 'aws' as const, row: 'AWS' },
  { id: 'azure' as const, row: 'Azure' },
  { id: 'gcp' as const, row: 'GCP' },
]

describe('palette load rows', () => {
  it('follow the results, and stand alone when nothing matches', () => {
    expect(withLoadRows(['s3', 'queue'], rows, 's3')).toEqual(['s3', 'queue', 'AWS', 'Azure', 'GCP'])
    expect(withLoadRows([], rows, 'zzz')).toEqual(['AWS', 'Azure', 'GCP'])
  })

  it('are hidden while the search box is empty', () => {
    expect(withLoadRows(['queue'], rows, '  ')).toEqual(['queue'])
  })

  it('put a provider named in the query first', () => {
    expect(withLoadRows(['x'], rows, 'Azure blob')).toEqual(['Azure', 'x', 'AWS', 'GCP'])
    expect(withLoadRows(['x'], rows, 'google')).toEqual(['GCP', 'x', 'AWS', 'Azure'])
    expect(withLoadRows(['x'], rows, 'laws')).toEqual(['x', 'AWS', 'Azure', 'GCP'])
  })
})
