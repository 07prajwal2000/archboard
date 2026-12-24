import { useEffect, useRef, useState } from 'react'
import { themeDiagram } from '../canvas'
import { byId, updateElements } from '../core/commands'
import { useStore } from '../core/store'
import { putDiagram, renderMermaid } from '../io'
import { keepUnfinished, showNotice, useUiStore } from './actions'
import { Dialog } from './Dialog'

/** Puts the edited source on the canvas as one undo step. */
async function apply(id: string | null, source: string) {
  const docId = useStore.getState().doc.id
  const before = id ? byId(id) : undefined
  if (id && (before?.type !== 'image' || before.mermaid === source)) return
  try {
    await putDiagram(id, source)
    if (!id) keepUnfinished('')
  } catch {
    if (useStore.getState().doc.id !== docId) return
    if (id) updateElements({ [id]: { mermaid: source } })
    else keepUnfinished(source)
    showNotice(id ? 'Mermaid error: the source is saved, the picture is the last valid one.' : 'Mermaid error: not added. Insert again to continue.', { kind: 'error' })
  }
}

/** Closing applies: the source is never thrown away, and undo takes it back. */
function done() {
  const target = useUiStore.getState().mermaid
  if (!target) return
  useUiStore.setState({ mermaid: null })
  void apply(target.id, target.source)
}

export function MermaidDialog() {
  const target = useUiStore((s) => s.mermaid)
  const [preview, setPreview] = useState({ url: '', error: '' })
  const source = target?.source
  const editor = useRef<HTMLTextAreaElement>(null)
  const open = !!target
  const theme = useStore((s) => s.theme)
  // A new diagram starts with the remembered style, like any element.
  const style = useStore((s) => s.doc.elements.find((e) => e.id === target?.id)?.style ?? s.style)

  useEffect(() => {
    if (source === undefined) return setPreview({ url: '', error: '' })
    let stale = false
    const timer = setTimeout(() => {
      renderMermaid(source).then(
        ({ file }) => { if (!stale) setPreview({ url: file.dataUrl, error: '' }) },
        (e: Error) => { if (!stale) setPreview((p) => ({ ...p, error: e.message })) },
      )
    }, 250)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [source])

  // autoFocus would run before the dialog is shown, which then moves focus to its first button.
  useEffect(() => { if (open) editor.current?.focus() }, [open])

  return (
    <Dialog open={open} onClose={done} label="Mermaid diagram" className="w-[min(1100px,95vw)] h-[min(700px,90vh)]">
      {target && (
        <>
          <div className="h-10 px-3 border-b border-line flex items-center justify-between shrink-0">
            <h2 className="text-[13px] font-semibold">Mermaid diagram</h2>
            <button type="button" onClick={done} title="Ctrl+Enter or Esc" className="h-7 px-3 rounded bg-accent text-panel text-[12px]">
              Done
            </button>
          </div>
          <div className="flex-1 min-h-0 grid grid-cols-2 max-md:grid-cols-1 max-md:grid-rows-2">
            <textarea
              ref={editor}
              aria-label="Mermaid source"
              spellCheck={false}
              value={target.source}
              onChange={(e) => useUiStore.setState({ mermaid: { ...target, source: e.target.value } })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault()
                  done()
                }
              }}
              className="min-h-0 resize-none bg-canvas p-3 font-mono text-[12px] leading-5 text-ink whitespace-pre outline-none border-r border-line max-md:border-r-0 max-md:border-b"
            />
            <div className="min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-auto p-3 flex bg-canvas">
                {preview.url && <img src={themeDiagram(preview.url, theme, style)} alt="Diagram preview" className="m-auto max-w-full max-h-full" />}
              </div>
              {preview.error && (
                <pre role="alert" className="max-h-32 overflow-auto border-t border-line px-3 py-2 font-mono text-[11px] text-danger whitespace-pre-wrap">
                  {preview.error}
                </pre>
              )}
            </div>
          </div>
        </>
      )}
    </Dialog>
  )
}
