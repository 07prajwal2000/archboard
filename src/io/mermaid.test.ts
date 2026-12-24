import { expect, test } from 'vitest'
import { renderMermaid } from './mermaid'

test('renders a sized picture that PNG export and theming can use', async () => {
  const { file, w, h } = await renderMermaid('flowchart LR\n A --> B')
  const svg = atob(file.dataUrl.split(',')[1])
  expect(svg).toContain(`width="${w}" height="${h}"`)
  expect(svg).toContain(' style="')
  expect(svg).toContain('var(--mermaid-primaryColor')
  expect(svg).not.toContain('foreignObject')
})

test('a broken source throws', async () => {
  await expect(renderMermaid('flowchart LR\n A[')).rejects.toThrow('line 2')
})
