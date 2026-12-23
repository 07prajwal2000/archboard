import type { ShapeRegistry } from '../core/contracts'
import { apiShape } from './api'
import { nodeShape } from './node'
import { scaled } from './scaled'
import { tableShape } from './table'
import { uiShape } from './ui'

export const shapes: ShapeRegistry = {
  node: nodeShape,
  table: scaled(tableShape),
  api: scaled(apiShape),
  ui: scaled(uiShape),
}

export { catalog, catalogCategories } from './catalog'
export { templates, type Template } from './templates'
export { Icon, searchIcons, hasIcon, resolveIconId, type IconEntry } from './icons'
export { getNodeAppearance, nodeAlign, setNodeAlign, type NodeOutline, type NodeAccent } from './node'
export { UI_KINDS, type UiKind } from './ui'
export { measureText } from './measure'
