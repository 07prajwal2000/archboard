import { beforeEach, expect, test } from 'vitest'
import { emptyDoc, loadDoc, useStore } from '../core/store'
import { callAgentTool } from './agent'

beforeEach(() => loadDoc(emptyDoc()))

const draw = (args: Record<string, unknown>) => callAgentTool('draw_mermaid', args) as Promise<{ id: string }>
const doc = () => useStore.getState().doc

test('draws, then redraws the same element and drops the old picture', async () => {
  const { id } = await draw({ source: 'flowchart LR\n A --> B' })
  await draw({ id, source: 'flowchart LR\n A --> B --> C' })
  expect(doc().elements).toMatchObject([{ id, type: 'image', mermaid: 'flowchart LR\n A --> B --> C' }])
  expect(Object.keys(doc().files)).toHaveLength(1)
  expect(useStore.getState().past).toHaveLength(2)
})

test('a broken source changes nothing and says which line', async () => {
  await expect(draw({ source: 'flowchart LR\n A[' })).rejects.toThrow('line 2')
  expect(doc().elements).toHaveLength(0)
})
