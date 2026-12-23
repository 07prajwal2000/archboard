import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, CodeXml, Copy, Download, Eye, X } from 'lucide-react'
import { useStore } from '../core/store'
import { convertGithubUrl, serializeJson } from '../io'
import { announce, useUiStore } from './actions'
import { Dialog } from './Dialog'
import { embedCode, embedDefaults, embedSrc, embedStyle, type EmbedOptions } from './embedCode'
import { downloadText, slugify } from './InterchangeDialog'

const close = () => useUiStore.setState({ embedOpen: false })

const field = 'h-8 px-2.5 rounded border border-line bg-raised text-[12px] text-ink placeholder:text-muted outline-none focus:border-accent'
const button = 'h-7 px-3 rounded border border-line bg-raised text-[12px] text-ink hover:border-muted/60 flex items-center gap-1.5 disabled:opacity-45 disabled:hover:border-line'

export function EmbedDialog() {
  const open = useUiStore((s) => s.embedOpen)
  return (
    <Dialog open={open} onClose={close} label="Embed in a page" className="w-[min(860px,calc(100vw-24px))] max-h-[90vh]">
      {/* Mounted only while open, so every opening starts clean. */}
      <EmbedForm />
    </Dialog>
  )
}

/** Why the address cannot be used, or nothing. */
function problem(address: string): string {
  if (!address) return ''
  try {
    convertGithubUrl(address)
    return ''
  } catch (err) {
    return (err as Error).message
  }
}

function EmbedForm() {
  const name = useStore((s) => s.doc.name)
  const [input, setInput] = useState('')
  const [fixed, setFixed] = useState(false)
  const [w, setW] = useState('600')
  const [h, setH] = useState('400')
  const [theme, setTheme] = useState(embedDefaults.theme)
  const [controls, setControls] = useState(embedDefaults.controls)
  const [transparent, setTransparent] = useState(embedDefaults.transparent)
  const [preview, setPreview] = useState(false)
  /** The code that was copied, so that the confirmation goes as soon as the code changes. */
  const [copiedCode, setCopiedCode] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const codeRef = useRef<HTMLTextAreaElement>(null)

  // After the parent's `showModal`, which would otherwise move the focus to the close button.
  useEffect(() => queueMicrotask(() => inputRef.current?.focus()), [])

  const address = input.trim()
  const error = problem(address)
  const valid = !!address && !error
  const px = (s: string, fallback: number) => Math.max(1, Math.round(Number(s)) || fallback)
  const options: EmbedOptions = {
    size: fixed ? { w: px(w, 600), h: px(h, 400) } : null,
    theme, controls, transparent,
  }
  const app = new URL('./', location.href).href
  const code = valid ? embedCode(app, address, name, options) : ''
  const src = valid ? embedSrc(app, address, options) : ''

  // Derived, not reset by an effect: an effect that sets state on every keystroke makes React drop fast input.
  const copied = !!code && copiedCode === code
  useEffect(() => {
    if (!copiedCode) return
    const timer = setTimeout(() => setCopiedCode(''), 1800)
    return () => clearTimeout(timer)
  }, [copiedCode])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(code)
      announce('Copied to clipboard')
    } catch {
      codeRef.current?.select()
      announce('Could not copy. The code is selected: copy it by hand.')
    }
  }

  return (
    <>
      <div className="flex items-center justify-between px-4 py-3 border-b border-line shrink-0">
        <h2 className="text-[14px] font-semibold text-ink flex items-center gap-2">
          <CodeXml className="w-4 h-4 text-muted" />
          <span>Embed in a page</span>
        </h2>
        <button
          type="button"
          onClick={close}
          aria-label="Close embed dialog"
          className="h-7 w-7 flex items-center justify-center rounded text-muted hover:text-ink hover:bg-raised"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Wide: the two sides scroll apart, so the guide stays in view. Narrow: one column, one scroll. */}
      <div className="min-h-0 overflow-y-auto md:flex md:overflow-hidden text-[12px]">
        <div className="min-w-0 md:flex-1 md:overflow-y-auto p-4 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-muted">Address of the published diagram file</span>
            <input
              ref={inputRef}
              type="url"
              required
              value={input}
              onChange={(e) => {
                setInput(e.target.value)
                setPreview(false)
              }}
              aria-invalid={!!error}
              aria-describedby={error ? 'embed-url-error' : undefined}
              placeholder="https://github.com/org/repo/blob/main/diagram.archboard.json"
              className={`${field} w-full`}
            />
          </label>
          {error && <p id="embed-url-error" role="alert" className="!mt-1.5 text-danger break-all">{error}</p>}

          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <label className="space-y-1.5">
              <span className="block text-muted">Size</span>
              <select value={fixed ? 'fixed' : ''} onChange={(e) => setFixed(!!e.target.value)} className={field}>
                <option value="">Responsive 16:9</option>
                <option value="fixed">Fixed size</option>
              </select>
            </label>
            {fixed &&
              ([['Width', w, setW], ['Height', h, setH]] as const).map(([label, value, set]) => (
                <label key={label} className="space-y-1.5">
                  <span className="block text-muted">{label} (px)</span>
                  <input type="number" min={1} value={value} onChange={(e) => set(e.target.value)} className={`${field} w-20`} />
                </label>
              ))}
            <label className="space-y-1.5">
              <span className="block text-muted">Theme</span>
              <select value={theme ?? ''} onChange={(e) => setTheme((e.target.value || null) as EmbedOptions['theme'])} className={field}>
                <option value="">Reader's system</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Toggle checked={controls} onChange={setControls}>Show zoom controls</Toggle>
            <Toggle checked={transparent} onChange={setTransparent}>Transparent background</Toggle>
          </div>
          {transparent && !theme && (
            <p role="status" className="text-danger">
              Set the theme to Light or Dark to match your page. The reader's system theme may not suit it.
            </p>
          )}

          <div className="space-y-1.5">
            <textarea
              ref={codeRef}
              readOnly
              rows={6}
              value={code}
              aria-label="Embed code"
              placeholder="Enter the file's address to get the code."
              onFocus={(e) => e.target.select()}
              className="w-full rounded border border-line bg-raised p-2.5 font-mono text-[11px] text-ink placeholder:text-muted outline-none focus:border-accent resize-y break-all"
            />
            <div className="flex justify-end gap-2">
              <button type="button" disabled={!valid} onClick={() => setPreview(true)} className={button}>
                <Eye className="w-3.5 h-3.5" />
                <span>Preview</span>
              </button>
              <button type="button" disabled={!valid} onClick={() => void copy()} className={button}>
                {copied ? <Check className="w-3.5 h-3.5 text-accent" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* The app's own status region is inert behind a modal dialog. */}
          <p role="status" className="sr-only">{copied ? 'Copied to clipboard' : ''}</p>

          {/* Keyed by address: changing `src` of a live iframe would add a history entry. */}
          {preview && valid && <iframe key={src} src={src} title="Preview of the embed" style={embedStyle(options)} className="block rounded" />}
        </div>

        <aside aria-label="How to embed" className="md:w-72 shrink-0 md:overflow-y-auto p-4 space-y-4 border-t md:border-t-0 md:border-l border-line text-muted">
          <Section title="What it is">
            <p>A read-only diagram in a blog post or docs page. Readers can pan, zoom and open their own editable copy.</p>
          </Section>
          <Section title="How">
            <ol className="list-decimal pl-4 space-y-1.5">
              <li>
                Download this canvas.
                <button
                  type="button"
                  onClick={() => downloadText(`${slugify(name)}.archboard.json`, serializeJson(useStore.getState().doc), 'application/json')}
                  className={`${button} mt-1.5`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              </li>
              <li>Put the file somewhere public, such as a GitHub repository.</li>
              <li>Paste its link here and copy the code into your page.</li>
            </ol>
          </Section>
          <Section title="Size">
            <p>Set on the iframe: any width and height. The diagram fits itself.</p>
          </Section>
          <Section title="Parameters">
            <dl className="space-y-1">
              {[
                ['url', 'The published diagram file.'],
                ['theme', "light or dark. Left out, the reader's system."],
                ['controls', '0 hides the zoom controls.'],
                ['background', '0 makes it transparent.'],
              ].map(([term, text]) => (
                <div key={term}>
                  <dt className="inline font-mono text-ink">{term}</dt>
                  <dd className="inline"> {text}</dd>
                </div>
              ))}
            </dl>
          </Section>
          <Section title="Good to know">
            <ul className="list-disc pl-4 space-y-1.5">
              <li>The page shows the published file. After later edits, upload the file again.</li>
              <li>The file must be public and allow loading from other sites. GitHub does.</li>
              <li>Your site must allow iframes. Some blog platforms do not.</li>
            </ul>
          </Section>
        </aside>
      </div>
    </>
  )
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-1.5 text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-accent" />
      <span>{children}</span>
    </label>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted">{title}</h3>
      {children}
    </section>
  )
}
