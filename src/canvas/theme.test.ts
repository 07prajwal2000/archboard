import { expect, test } from 'vitest'
import { diagramVars } from './theme'

const of = (token: string) => `<${token}>`

test('a diagram follows the theme until stroke or fill is picked', () => {
  const themed = diagramVars({ stroke: 'auto', fill: 'none' }, of)
  expect(themed).toMatchObject({ primaryColor: '<panel>', primaryBorderColor: '<muted>', textColor: '<ink>', sequenceNumberColor: '<canvas>' })

  const picked = diagramVars({ stroke: '#c93434', fill: '#1f2937' }, of)
  expect(picked).toMatchObject({ mainBkg: '#1f2937', nodeBorder: '#c93434', lineColor: '#c93434', nodeTextColor: '#c93434' })
})

test('text stays readable on a fill, and no stroke keeps the lines', () => {
  const vars = diagramVars({ stroke: 'none', fill: '#1f2937' }, of)
  expect(vars).toMatchObject({ nodeTextColor: '#ffffff', nodeBorder: 'transparent', lineColor: '<muted>' })
})
