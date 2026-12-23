import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import { canvasActions } from '../canvas'
import { insertAt } from '../core/commands'
import { emptyDoc, loadDoc, useStore } from '../core/store'
import { elementsToSql } from '../interchange'
import { agentTools } from '../io'
import { templates as real } from '../shapes'
import { getAllActions } from '../ui'
import { agentCode, shortcuts, sql, templates, tools } from './content'
import { ago } from './recents'
import sizes from './sizes.json'

test('what Home says about the editor is true', () => {
  for (const [id, label, description] of templates) expect(real.find((t) => t.id === id)).toMatchObject({ label, description })
  const actions = [...canvasActions, ...getAllActions()]
  for (const [id, key] of shortcuts) expect(actions.find((a) => a.id === id)?.keys, id).toContain(key)
  expect(tools).toEqual(agentTools.map((t) => t.name))
  for (const [, name] of agentCode.matchAll(/call\('(\w+)'/g)) expect(tools).toContain(name)

  loadDoc(emptyDoc())
  insertAt(real.find((t) => t.id === 'ecommerce-schema')!.create(), { x: 0, y: 0 })
  expect(elementsToSql(useStore.getState().doc.elements)).toContain(sql)
  for (const id of Object.keys(sizes)) for (const theme of ['light', 'dark']) expect(existsSync(`public/home/${id}-${theme}.svg`)).toBe(true)
})

test('times read naturally', () => {
  const now = Date.UTC(2026, 0, 31, 12), minutes = (n: number) => ago(now - n * 60_000, now)
  expect([0.5, 4, 95, 60 * 25, 60 * 24 * 10, 60 * 24 * 400].map(minutes)).toEqual(['just now', '4 minutes ago', '1 hour ago', 'yesterday', 'last week', 'last year'])
  // A clock that was set back must not break the page.
  expect(minutes(-5)).toBe('in 5 minutes')
})
