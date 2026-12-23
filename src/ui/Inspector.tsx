import { useMemo, useRef } from 'react'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  ChevronDown,
  ChevronUp,
  Copy,
  Group,
  Lock,
  Plus,
  Trash2,
  Ungroup,
  Unlock,
  X,
} from 'lucide-react'
import { boundsOf } from '../canvas'
import { setNodeAlign } from '../shapes'
import { noteFills, updateElements } from '../core/commands'
import { newId, useStore } from '../core/store'
import type {
  ApiElement,
  ArrowHead,
  Column,
  Endpoint,
  HttpMethod,
  LineElement,
  NodeElement,
  Style,
  TableElement,
} from '../core/types'
import { duplicateSelection, runCanvasAction, toggleLockSelection, useUiStore } from './actions'
import { IconPicker } from './IconPicker'
import { ColorControl, FieldRow, GestureSlider, PropsEditor, ScrubInput, Section, SegmentedControl, sharedValue } from './InspectorControls'
import { ResizeHandle } from './ResizeHandle'

const ARROW_HEADS: { value: ArrowHead; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'dot', label: 'Dot' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'one', label: 'One (1)' },
  { value: 'many', label: 'Many (N)' },
  { value: 'zero-one', label: 'Zero or One' },
  { value: 'zero-many', label: 'Zero or Many' },
]

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'WS']

const tenth = (n: number) => Math.round(n * 10) / 10

export function Inspector() {
  const open = useUiStore((s) => s.rightOpen)
  const rightWidth = useUiStore((s) => s.rightWidth)
  const leftOpen = useUiStore((s) => s.leftOpen)
  const leftWidth = useUiStore((s) => s.leftWidth)
  const docElements = useStore((s) => s.doc.elements)
  const selectionIds = useStore((s) => s.selection)
  const defaultStyle = useStore((s) => s.style)
  const panelRef = useRef<HTMLElement>(null)

  const selected = useMemo(() => {
    const idSet = new Set(selectionIds)
    return docElements.filter((e) => idSet.has(e.id))
  }, [docElements, selectionIds])

  if (!open) return null

  const hasSel = selected.length > 0
  const single = selected.length === 1 ? selected[0] : null
  const allLocked = hasSel && selected.every((e) => e.locked)
  const anyGrouped = selected.some((e) => e.groupIds.length > 0)

  const patchAll = (patch: Record<string, unknown>) => {
    if (!hasSel) return
    updateElements(Object.fromEntries(selected.map((e) => [e.id, patch])))
  }

  const allNotes = hasSel && selected.every((e) => e.type === 'note')

  const patchStyle = (partial: Partial<Style>) => {
    if (hasSel) {
      updateElements(Object.fromEntries(selected.map((e) => [e.id, { style: partial }])))
    }
    // A note's colors and alignment are its own, not defaults for the next rectangle.
    if (!allNotes) useStore.setState((s) => ({ style: { ...s.style, ...partial } }))
  }

  /** Relative step helper so mixed multi-selections step each element from its own value. */
  const stepSelected = (
    delta: number,
    clamp: (n: number) => number,
    get: (e: (typeof selected)[number]) => number,
    apply: (next: number) => Record<string, unknown>,
  ) => {
    const patches = Object.fromEntries(
      selected.map((e) => [e.id, apply(clamp(get(e) + delta))]),
    )
    updateElements(patches)
  }

  const sideOf = (e: (typeof selected)[number], k: 'w' | 'h') => (e.angle === 0 ? boundsOf([e])[k] : e[k])

  /** Never store less than the content needs: stepping there would change nothing but the undo stack. */
  const resize = (k: 'w' | 'h', next: (current: number) => number) =>
    updateElements(
      Object.fromEntries(
        selected.map((e) => {
          const floor = e.angle === 0 ? boundsOf([{ ...e, [k]: 1 }])[k] : 1
          return [e.id, { [k]: Math.max(next(sideOf(e, k)), floor) }]
        }),
      ),
    )

  const styleOf = <K extends keyof Style>(key: K) =>
    hasSel ? sharedValue(selected.map((e) => e.style[key])) : defaultStyle[key]

  const allLines = hasSel && selected.every((e) => e.type === 'line' || e.type === 'arrow')
  const allNodes = hasSel && selected.every((e) => e.type === 'node')
  const lineEls = allLines ? (selected as LineElement[]) : []
  const nodeEls = allNodes ? (selected as NodeElement[]) : []

  const headerTitle = !hasSel
    ? 'Defaults'
    : single
      ? single.type.toUpperCase()
      : `${selected.length} selected`

  return (
    <aside
      ref={panelRef}
      aria-label="Inspector"
      style={{ width: `${rightWidth}px` }}
      className="relative shrink-0 h-full bg-panel border-l border-line flex flex-col z-10 max-md:!w-[min(300px,88vw)] max-md:absolute max-md:right-0 max-md:top-0 max-md:bottom-0 max-md:z-30"
    >
      <ResizeHandle
        side="right"
        width={rightWidth}
        otherOpenWidth={leftOpen ? leftWidth : 0}
        panelRef={panelRef}
        onCommit={(next) => useUiStore.setState({ rightWidth: next })}
        label="Resize inspector panel"
      />
      <div className="h-9 px-3 border-b border-line flex items-center justify-between shrink-0">
        <span className="text-[11px] font-semibold tracking-wide text-ink uppercase">{headerTitle}</span>
        <div className="flex items-center gap-0.5">
          {hasSel && (
            <>
              <button
                type="button"
                onClick={toggleLockSelection}
                aria-label={allLocked ? 'Unlock selection' : 'Lock selection'}
                aria-pressed={allLocked}
                title={allLocked ? 'Unlock' : 'Lock'}
                className="h-6 w-6 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
              >
                {allLocked ? <Lock className="w-3.5 h-3.5 text-accent" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={duplicateSelection}
                aria-label="Duplicate selection"
                title="Duplicate"
                className="h-6 w-6 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => runCanvasAction('edit.delete')}
                aria-label="Delete selection"
                title="Delete"
                className="h-6 w-6 flex items-center justify-center rounded text-muted hover:text-danger hover:bg-raised"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => useUiStore.setState({ rightOpen: false })}
            aria-label="Close inspector panel"
            className="h-6 w-6 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-stable">
        {!hasSel && (
          <div className="px-3 py-2 text-[11px] text-muted border-b border-line bg-raised/50">
            Style applied to new elements. Select elements to inspect geometry and content.
          </div>
        )}

        {/* Transform */}
        {hasSel && (
          <Section title="Transform">
            <div className="grid grid-cols-2 gap-1.5">
              <ScrubInput
                label="X"
                ariaLabel="X position"
                value={sharedValue(selected.map((e) => tenth(e.x)))}
                onChange={(x) => patchAll({ x })}
                onStep={(delta, clamp) => stepSelected(delta, clamp, (e) => e.x, (x) => ({ x }))}
              />
              <ScrubInput
                label="Y"
                ariaLabel="Y position"
                value={sharedValue(selected.map((e) => tenth(e.y)))}
                onChange={(y) => patchAll({ y })}
                onStep={(delta, clamp) => stepSelected(delta, clamp, (e) => e.y, (y) => ({ y }))}
              />
              <ScrubInput
                label="W"
                ariaLabel="Width"
                min={1}
                value={sharedValue(selected.map((e) => tenth(sideOf(e, 'w'))))}
                onChange={(w) => resize('w', () => w)}
                onStep={(delta, clamp) => resize('w', (cur) => clamp(cur + delta))}
              />
              <ScrubInput
                label="H"
                ariaLabel="Height"
                min={1}
                value={sharedValue(selected.map((e) => tenth(sideOf(e, 'h'))))}
                onChange={(h) => resize('h', () => h)}
                onStep={(delta, clamp) => resize('h', (cur) => clamp(cur + delta))}
              />
              <ScrubInput
                label="∠"
                ariaLabel="Angle"
                value={sharedValue(selected.map((e) => tenth((e.angle * 180) / Math.PI)))}
                onChange={(deg) => patchAll({ angle: (deg * Math.PI) / 180 })}
                onStep={(delta, clamp) =>
                  stepSelected(delta, clamp, (e) => (e.angle * 180) / Math.PI, (deg) => ({
                    angle: (deg * Math.PI) / 180,
                  }))
                }
                suffix="°"
              />
            </div>
          </Section>
        )}

        {/* Arrange: align, distribute, z-order, group */}
        {hasSel && (
          <Section title="Arrange">
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => runCanvasAction('arrange.back')}
                title="Send to back"
                aria-label="Send to back"
                className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60 text-ink"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => runCanvasAction('arrange.backward')}
                title="Send backward"
                aria-label="Send backward"
                className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60 text-ink"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => runCanvasAction('arrange.forward')}
                title="Bring forward"
                aria-label="Bring forward"
                className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60 text-ink"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => runCanvasAction('arrange.front')}
                title="Bring to front"
                aria-label="Bring to front"
                className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60 text-ink"
              >
                <ArrowUpToLine className="w-3.5 h-3.5" />
              </button>
            </div>

            {selected.length >= 2 && (
              <div className="grid grid-cols-6 gap-1">
                <button type="button" onClick={() => runCanvasAction('arrange.alignLeft')} title="Align left" aria-label="Align left" className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60">
                  <AlignStartHorizontal className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => runCanvasAction('arrange.alignCenter')} title="Align center horizontally" aria-label="Align center horizontally" className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60">
                  <AlignCenterHorizontal className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => runCanvasAction('arrange.alignRight')} title="Align right" aria-label="Align right" className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60">
                  <AlignEndHorizontal className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => runCanvasAction('arrange.alignTop')} title="Align top" aria-label="Align top" className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60">
                  <AlignStartVertical className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => runCanvasAction('arrange.alignMiddle')} title="Align center vertically" aria-label="Align center vertically" className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60">
                  <AlignCenterVertical className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => runCanvasAction('arrange.alignBottom')} title="Align bottom" aria-label="Align bottom" className="h-7 flex items-center justify-center rounded border border-line bg-raised hover:border-muted/60">
                  <AlignEndVertical className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {(selected.length >= 2 || anyGrouped) && (
              <div className="flex items-center gap-1">
                {selected.length >= 3 && (
                  <>
                    <button
                      type="button"
                      onClick={() => runCanvasAction('arrange.distributeX')}
                      title="Distribute horizontally"
                      aria-label="Distribute horizontally"
                      className="h-7 flex-1 flex items-center justify-center gap-1 rounded border border-line bg-raised hover:border-muted/60 text-[11px]"
                    >
                      <AlignHorizontalDistributeCenter className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => runCanvasAction('arrange.distributeY')}
                      title="Distribute vertically"
                      aria-label="Distribute vertically"
                      className="h-7 flex-1 flex items-center justify-center gap-1 rounded border border-line bg-raised hover:border-muted/60 text-[11px]"
                    >
                      <AlignVerticalDistributeCenter className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {selected.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => runCanvasAction('arrange.group')}
                    title="Group"
                    className="h-7 flex-1 flex items-center justify-center gap-1 rounded border border-line bg-raised hover:border-muted/60 text-[11px]"
                  >
                    <Group className="w-3.5 h-3.5" />
                    <span>Group</span>
                  </button>
                )}
                {anyGrouped && (
                  <button
                    type="button"
                    onClick={() => runCanvasAction('arrange.ungroup')}
                    title="Ungroup"
                    className="h-7 flex-1 flex items-center justify-center gap-1 rounded border border-line bg-raised hover:border-muted/60 text-[11px]"
                  >
                    <Ungroup className="w-3.5 h-3.5" />
                    <span>Ungroup</span>
                  </button>
                )}
              </div>
            )}
          </Section>
        )}

        {/* Style */}
        <Section title="Style">
          <div className="space-y-1">
            <span className="text-[11px] text-muted">{allNotes ? 'Text color' : 'Stroke'}</span>
            <ColorControl label={allNotes ? 'Text color' : 'Stroke'} allowNone={!allNotes} value={styleOf('stroke')} onChange={(stroke) => patchStyle({ stroke })} />
          </div>
          <div className="space-y-1">
            <span className="text-[11px] text-muted">Fill</span>
            {allNotes ? (
              <div role="group" aria-label="Note color" className="flex items-center gap-1">
                {noteFills.map(({ name, value }) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => patchStyle({ fill: value })}
                    aria-label={`Fill: ${name}`}
                    aria-pressed={styleOf('fill') === value}
                    title={name[0].toUpperCase() + name.slice(1)}
                    className={`h-[18px] w-[18px] rounded border shrink-0 ${styleOf('fill') === value ? 'border-accent ring-1 ring-accent' : 'border-line'}`}
                    style={{ backgroundColor: value }}
                  />
                ))}
              </div>
            ) : (
              <ColorControl label="Fill" value={styleOf('fill')} onChange={(fill) => patchStyle({ fill })} />
            )}
          </div>
          {!allNotes && (<>
          <FieldRow label="Width">
            <GestureSlider
              label="Stroke width"
              min={0.5}
              max={8}
              step={0.5}
              value={styleOf('strokeWidth')}
              onChange={(strokeWidth) => patchStyle({ strokeWidth })}
            />
          </FieldRow>
          <FieldRow label="Dash">
            <SegmentedControl
              label="Stroke dash"
              value={styleOf('dash')}
              onChange={(dash) => patchStyle({ dash })}
              options={[
                { value: 'solid', label: 'Solid' },
                { value: 'dashed', label: 'Dash' },
                { value: 'dotted', label: 'Dot' },
              ]}
            />
          </FieldRow>
          </>)}
          <FieldRow label="Opacity">
            <GestureSlider
              label="Opacity"
              min={0}
              max={1}
              step={0.05}
              value={styleOf('opacity')}
              format={(n) => `${Math.round(n * 100)}%`}
              onChange={(opacity) => patchStyle({ opacity })}
            />
          </FieldRow>
          {!allNotes && <FieldRow label="Radius">
            <GestureSlider
              label="Corner radius"
              min={0}
              max={40}
              step={1}
              value={styleOf('radius')}
              onChange={(radius) => patchStyle({ radius })}
            />
          </FieldRow>}
        </Section>

        {/* Typography */}
        <Section title="Text">
          <FieldRow label="Font">
            <SegmentedControl
              label="Font family"
              value={styleOf('font')}
              onChange={(font) => patchStyle({ font })}
              options={[
                { value: 'sans', label: 'Sans' },
                { value: 'mono', label: <span className="font-mono">Mono</span> },
              ]}
            />
          </FieldRow>
          <FieldRow label="Size">
            <ScrubInput
              label="px"
              ariaLabel="Font size"
              allowDecimal={false}
              min={8}
              max={96}
              value={styleOf('fontSize')}
              onChange={(fontSize) => patchStyle({ fontSize })}
              onStep={(delta, clamp) => {
                if (hasSel) {
                  updateElements(
                    Object.fromEntries(
                      selected.map((e) => [e.id, { style: { fontSize: clamp(e.style.fontSize + delta) } }]),
                    ),
                  )
                }
                if (!allNotes) useStore.setState((s) => ({
                  style: { ...s.style, fontSize: clamp(s.style.fontSize + delta) },
                }))
              }}
            />
          </FieldRow>
          <FieldRow label="Align">
            <SegmentedControl
              label="Text align"
              value={styleOf('align')}
              onChange={(align) => {
                  // With nothing selected this is a default, which new nodes follow too.
                  if (!hasSel) setNodeAlign(align)
                  patchStyle({ align })
                }}
              options={[
                { value: 'left', label: <AlignLeft className="w-3.5 h-3.5" />, title: 'Left' },
                { value: 'center', label: <AlignCenter className="w-3.5 h-3.5" />, title: 'Center' },
                { value: 'right', label: <AlignRight className="w-3.5 h-3.5" />, title: 'Right' },
              ]}
            />
          </FieldRow>
        </Section>

        {/* Lines & Arrows */}
        {allLines && (
          <Section title="Connector">
            <FieldRow label="Routing">
              <SegmentedControl
                label="Line routing"
                value={sharedValue(lineEls.map((e) => e.routing))}
                onChange={(routing) => patchAll({ routing })}
                options={[
                  { value: 'straight', label: 'Straight' },
                  { value: 'elbow', label: 'Elbow' },
                  { value: 'curve', label: 'Curve' },
                ]}
              />
            </FieldRow>
            <FieldRow label="Start">
              <select
                aria-label="Start arrowhead"
                value={sharedValue(lineEls.map((e) => e.startHead))}
                onChange={(e) => {
                  if (e.target.value !== 'mixed') patchAll({ startHead: e.target.value })
                }}
                className="h-7 w-full rounded border border-line bg-raised px-1.5 text-[12px] text-ink outline-none focus:border-accent"
              >
                {sharedValue(lineEls.map((e) => e.startHead)) === 'mixed' && <option value="mixed">Mixed</option>}
                {ARROW_HEADS.map((h) => (
                  <option key={h.value} value={h.value}>{h.label}</option>
                ))}
              </select>
            </FieldRow>
            <FieldRow label="End">
              <select
                aria-label="End arrowhead"
                value={sharedValue(lineEls.map((e) => e.endHead))}
                onChange={(e) => {
                  if (e.target.value !== 'mixed') patchAll({ endHead: e.target.value })
                }}
                className="h-7 w-full rounded border border-line bg-raised px-1.5 text-[12px] text-ink outline-none focus:border-accent"
              >
                {sharedValue(lineEls.map((e) => e.endHead)) === 'mixed' && <option value="mixed">Mixed</option>}
                {ARROW_HEADS.map((h) => (
                  <option key={h.value} value={h.value}>{h.label}</option>
                ))}
              </select>
            </FieldRow>
            {single && (
              <FieldRow label="Label">
                <input
                  type="text"
                  value={lineEls[0].text}
                  onChange={(e) => patchAll({ text: e.target.value })}
                  className="h-7 w-full rounded border border-line bg-raised px-2 text-[12px] text-ink outline-none focus:border-accent"
                />
              </FieldRow>
            )}
          </Section>
        )}

        {/* Nodes */}
        {allNodes && (
          <Section title="Node">
            {single && (
              <>
                <FieldRow label="Name">
                  <input
                    type="text"
                    value={nodeEls[0].text}
                    onChange={(e) => patchAll({ text: e.target.value })}
                    className="h-7 w-full rounded border border-line bg-raised px-2 text-[12px] text-ink outline-none focus:border-accent"
                  />
                </FieldRow>
                <FieldRow label="Subtitle">
                  <input
                    type="text"
                    value={nodeEls[0].subtitle}
                    onChange={(e) => patchAll({ subtitle: e.target.value })}
                    className="h-7 w-full rounded border border-line bg-raised px-2 text-[12px] text-ink outline-none focus:border-accent"
                  />
                </FieldRow>
              </>
            )}
            <FieldRow label="Icon">
              <IconPicker
                value={sharedValue(nodeEls.map((e) => e.icon))}
                onChange={(icon) => patchAll({ icon })}
              />
            </FieldRow>
            {single && (
              <div className="pt-1 space-y-1">
                <span className="text-[11px] text-muted">Properties</span>
                <PropsEditor
                  propsMap={nodeEls[0].props}
                  onChange={(props) => patchAll({ props })}
                />
              </div>
            )}
          </Section>
        )}

        {/* Single-element specialized editors */}
        {single?.type === 'table' && <TableInspector el={single} />}
        {single?.type === 'api' && <ApiInspector el={single} />}
        {single?.type === 'frame' && (
          <Section title="Frame">
            <FieldRow label="Name">
              <input
                type="text"
                value={single.name}
                onChange={(e) => updateElements({ [single.id]: { name: e.target.value } })}
                className="h-7 w-full rounded border border-line bg-raised px-2 text-[12px] text-ink outline-none focus:border-accent"
              />
            </FieldRow>
          </Section>
        )}
        {single && (single.type === 'rect' || single.type === 'ellipse' || single.type === 'diamond' || single.type === 'note' || single.type === 'text') && (
          <Section title="Content">
            <textarea
              rows={3}
              aria-label="Element text"
              value={single.text}
              onChange={(e) => updateElements({ [single.id]: { text: e.target.value } })}
              className="w-full rounded border border-line bg-raised p-2 text-[12px] text-ink outline-none focus:border-accent resize-y"
            />
          </Section>
        )}
        {single?.type === 'ui' && (
          <Section title="Wireframe">
            <FieldRow label="Kind">
              <input
                type="text"
                value={single.kind}
                onChange={(e) => updateElements({ [single.id]: { kind: e.target.value } })}
                className="h-7 w-full rounded border border-line bg-raised px-2 text-[12px] font-mono text-ink outline-none focus:border-accent"
              />
            </FieldRow>
            <FieldRow label="Text">
              <input
                type="text"
                value={single.text}
                onChange={(e) => updateElements({ [single.id]: { text: e.target.value } })}
                className="h-7 w-full rounded border border-line bg-raised px-2 text-[12px] text-ink outline-none focus:border-accent"
              />
            </FieldRow>
            <div className="pt-1 space-y-1">
              <span className="text-[11px] text-muted">Props</span>
              <PropsEditor
                propsMap={single.props}
                onChange={(props) => updateElements({ [single.id]: { props } })}
              />
            </div>
          </Section>
        )}
      </div>
    </aside>
  )
}

function TableInspector({ el }: { el: TableElement }) {
  const setColumns = (columns: Column[]) => updateElements({ [el.id]: { columns } })

  const updateCol = (id: string, patch: Partial<Column>) => {
    setColumns(el.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  }

  const moveCol = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= el.columns.length) return
    const next = [...el.columns]
    ;[next[idx], next[target]] = [next[target], next[idx]]
    setColumns(next)
  }

  const addCol = () => {
    setColumns([
      ...el.columns,
      { id: newId(), name: 'column', dataType: 'text', pk: false, fk: false, unique: false, nullable: true },
    ])
  }

  return (
    <Section title="Table">
      <FieldRow label="Name">
        <input
          type="text"
          value={el.name}
          onChange={(e) => updateElements({ [el.id]: { name: e.target.value } })}
          className="h-7 w-full rounded border border-line bg-raised px-2 text-[12px] font-mono text-ink outline-none focus:border-accent"
        />
      </FieldRow>

      <div className="flex items-center justify-between pt-1">
        <span className="text-[11px] text-muted">Columns ({el.columns.length})</span>
        <button
          type="button"
          onClick={addCol}
          className="h-6 px-2 rounded border border-line bg-raised hover:border-muted/60 text-[11px] flex items-center gap-1"
        >
          <Plus className="w-3 h-3" />
          <span>Add</span>
        </button>
      </div>

      <div className="space-y-1.5">
        {el.columns.map((col, idx) => (
          <div key={col.id} className="p-1.5 rounded border border-line bg-raised/60 space-y-1">
            <div className="flex items-center gap-1">
              <input
                type="text"
                value={col.name}
                aria-label="Column name"
                onChange={(e) => updateCol(col.id, { name: e.target.value })}
                className="h-6 flex-1 min-w-0 px-1.5 rounded border border-line bg-panel text-[11px] font-mono text-ink outline-none focus:border-accent"
              />
              <input
                type="text"
                value={col.dataType}
                aria-label="Column type"
                onChange={(e) => updateCol(col.id, { dataType: e.target.value })}
                className="h-6 w-20 px-1.5 rounded border border-line bg-panel text-[11px] font-mono text-muted outline-none focus:border-accent focus:text-ink"
              />
            </div>
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-0.5">
                {(['pk', 'fk', 'unique', 'nullable'] as const).map((flag) => {
                  const short = flag === 'unique' ? 'UQ' : flag === 'nullable' ? 'NN' : flag.toUpperCase()
                  const active = flag === 'nullable' ? !col.nullable : col[flag]
                  return (
                    <button
                      key={flag}
                      type="button"
                      title={flag === 'nullable' ? 'Not null' : flag}
                      aria-pressed={active}
                      onClick={() => updateCol(col.id, { [flag]: !col[flag] })}
                      className={`h-5 px-1.5 rounded text-[9px] font-mono border ${
                        active ? 'bg-accent-soft text-accent border-accent/50' : 'bg-panel text-muted border-line hover:text-ink'
                      }`}
                    >
                      {short}
                    </button>
                  )
                })}
              </div>
              <div className="flex items-center gap-0.5">
                <button type="button" onClick={() => moveCol(idx, -1)} disabled={idx === 0} aria-label="Move column up" className="h-5 w-5 flex items-center justify-center rounded text-muted hover:text-ink disabled:opacity-30">
                  <ChevronUp className="w-3 h-3" />
                </button>
                <button type="button" onClick={() => moveCol(idx, 1)} disabled={idx === el.columns.length - 1} aria-label="Move column down" className="h-5 w-5 flex items-center justify-center rounded text-muted hover:text-ink disabled:opacity-30">
                  <ChevronDown className="w-3 h-3" />
                </button>
                <button type="button" onClick={() => setColumns(el.columns.filter((c) => c.id !== col.id))} aria-label="Delete column" className="h-5 w-5 flex items-center justify-center rounded text-muted hover:text-danger">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Section>
  )
}

function ApiInspector({ el }: { el: ApiElement }) {
  const setEndpoints = (endpoints: Endpoint[]) => updateElements({ [el.id]: { endpoints } })

  const updateEp = (id: string, patch: Partial<Endpoint>) => {
    setEndpoints(el.endpoints.map((ep) => (ep.id === id ? { ...ep, ...patch } : ep)))
  }

  const moveEp = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= el.endpoints.length) return
    const next = [...el.endpoints]
    ;[next[idx], next[target]] = [next[target], next[idx]]
    setEndpoints(next)
  }

  const addEp = () => {
    setEndpoints([
      ...el.endpoints,
      { id: newId(), method: 'GET', path: '/items', summary: '', request: '', response: '' },
    ])
  }

  return (
    <Section title="API">
      <FieldRow label="Name">
        <input
          type="text"
          value={el.name}
          onChange={(e) => updateElements({ [el.id]: { name: e.target.value } })}
          className="h-7 w-full rounded border border-line bg-raised px-2 text-[12px] text-ink outline-none focus:border-accent"
        />
      </FieldRow>
      <FieldRow label="Base URL">
        <input
          type="text"
          value={el.baseUrl}
          onChange={(e) => updateElements({ [el.id]: { baseUrl: e.target.value } })}
          className="h-7 w-full rounded border border-line bg-raised px-2 text-[12px] font-mono text-ink outline-none focus:border-accent"
        />
      </FieldRow>

      <div className="flex items-center justify-between pt-1">
        <span className="text-[11px] text-muted">Endpoints ({el.endpoints.length})</span>
        <button
          type="button"
          onClick={addEp}
          className="h-6 px-2 rounded border border-line bg-raised hover:border-muted/60 text-[11px] flex items-center gap-1"
        >
          <Plus className="w-3 h-3" />
          <span>Add</span>
        </button>
      </div>

      <div className="space-y-1.5">
        {el.endpoints.map((ep, idx) => (
          <div key={ep.id} className="p-1.5 rounded border border-line bg-raised/60 space-y-1">
            <div className="flex items-center gap-1">
              <select
                aria-label="HTTP method"
                value={ep.method}
                onChange={(e) => updateEp(ep.id, { method: e.target.value as HttpMethod })}
                className="h-6 rounded border border-line bg-panel px-1 text-[10px] font-mono font-semibold text-ink outline-none focus:border-accent"
              >
                {HTTP_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <input
                type="text"
                value={ep.path}
                aria-label="Endpoint path"
                onChange={(e) => updateEp(ep.id, { path: e.target.value })}
                className="h-6 flex-1 min-w-0 px-1.5 rounded border border-line bg-panel text-[11px] font-mono text-ink outline-none focus:border-accent"
              />
            </div>
            <input
              type="text"
              value={ep.summary}
              placeholder="Summary"
              aria-label="Endpoint summary"
              onChange={(e) => updateEp(ep.id, { summary: e.target.value })}
              className="h-6 w-full px-1.5 rounded border border-line bg-panel text-[11px] text-ink placeholder:text-muted outline-none focus:border-accent"
            />
            <div className="grid grid-cols-2 gap-1">
              <input
                type="text"
                value={ep.request}
                placeholder="Req"
                aria-label="Request schema"
                onChange={(e) => updateEp(ep.id, { request: e.target.value })}
                className="h-6 px-1.5 rounded border border-line bg-panel text-[10px] font-mono text-muted focus:text-ink outline-none focus:border-accent"
              />
              <input
                type="text"
                value={ep.response}
                placeholder="Res"
                aria-label="Response schema"
                onChange={(e) => updateEp(ep.id, { response: e.target.value })}
                className="h-6 px-1.5 rounded border border-line bg-panel text-[10px] font-mono text-muted focus:text-ink outline-none focus:border-accent"
              />
            </div>
            <div className="flex items-center justify-end gap-0.5">
              <button type="button" onClick={() => moveEp(idx, -1)} disabled={idx === 0} aria-label="Move endpoint up" className="h-5 w-5 flex items-center justify-center rounded text-muted hover:text-ink disabled:opacity-30">
                <ChevronUp className="w-3 h-3" />
              </button>
              <button type="button" onClick={() => moveEp(idx, 1)} disabled={idx === el.endpoints.length - 1} aria-label="Move endpoint down" className="h-5 w-5 flex items-center justify-center rounded text-muted hover:text-ink disabled:opacity-30">
                <ChevronDown className="w-3 h-3" />
              </button>
              <button type="button" onClick={() => setEndpoints(el.endpoints.filter((x) => x.id !== ep.id))} aria-label="Delete endpoint" className="h-5 w-5 flex items-center justify-center rounded text-muted hover:text-danger">
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </Section>
  )
}
