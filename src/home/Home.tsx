import { CornerDownLeft, FolderOpen, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { agentCode, REPO, SHOWCASE, shortcuts, sql, templates, tools } from './content'
import './home.css'
import type { Handle, Start } from './open'
import { ago, readRecents, type Recents } from './recents'
import sizes from './sizes.json'
import { updateReady } from '../update'

type Open = (start: Start) => Promise<void>
interface Props { recents: Recents; open: Open; preload: () => unknown }

const wrap = 'mx-auto w-full max-w-[1200px] px-4 sm:px-6'
const primary = 'inline-flex h-11 items-center gap-2 rounded-md bg-accent px-5 font-medium text-canvas hover:opacity-90'
const secondary = 'inline-flex h-11 items-center gap-2 rounded-md border border-line bg-panel px-5 font-medium hover:border-muted'
const link = 'underline decoration-muted/50 underline-offset-4 hover:decoration-ink'
const columns = 'grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]'
const h2 = 'text-[24px] font-semibold leading-tight tracking-[-0.01em]'
const h3 = 'text-[17px] font-semibold leading-snug'

const plain = (e: MouseEvent) => e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey
const address = (s: Start) =>
  s === 'new' ? '?new' : 'id' in s ? `?c=${encodeURIComponent(s.id)}` : 'template' in s ? `?template=${s.template}` : './'

export function Home({ recents: first, open, preload }: Props) {
  const [recents, setRecents] = useState(first)
  // Canvases can change in another tab.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void readRecents().then((r) => setRecents((old) => (r.failed ? old : r)))
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])
  // Someone with canvases is about to open one. Everyone else gets the editor's code once they reach for a link into it.
  const returning = !!recents.last
  useEffect(() => {
    if (!returning) return
    // Not requestIdleCallback, which Safari lacks. The page is painted by then, and that is what matters.
    const id = setTimeout(preload, 500)
    return () => clearTimeout(id)
  }, [returning, preload])

  /** Real links, so that a new tab works; an ordinary click opens in place. */
  const to = (start: Start) => ({
    href: address(start),
    onClick: (e: MouseEvent) => {
      // After an update the editor's old code is gone, so the link is followed for real.
      if (!plain(e) || updateReady) return
      e.preventDefault()
      void open(start)
    },
    onPointerEnter: preload,
    onFocus: preload,
  })

  return (
    <div className="home min-h-full bg-canvas text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-10 focus:rounded focus:bg-panel focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className={`${wrap} flex h-16 items-center justify-between gap-4`}>
        <span className="flex items-center gap-2.5 text-[16px] font-semibold">
          <img src="./icon.svg" alt="" width={26} height={26} />
          Archboard
        </span>
        <nav aria-label="Main" className="flex items-center gap-1 text-[14px]">
          <a href="#templates" className="rounded px-3 py-2 text-muted hover:text-ink">Templates</a>
          <a href={REPO} className="rounded px-3 py-2 text-muted hover:text-ink">GitHub</a>
        </nav>
      </header>
      <main id="main">
        {recents.last
          ? <Workspace recents={recents} last={recents.last} open={open} to={to} preload={preload} />
          : <Introduction failed={recents.failed} open={open} to={to} preload={preload} />}
      </main>
      <Footer />
    </div>
  )
}

interface Parts { open: Open; to: (start: Start) => object; preload: () => unknown }

// ---- with canvases: a place to continue ----

const SHOWN = 8

function Workspace({ recents, last, open, to, preload }: Parts & { recents: Recents; last: NonNullable<Recents['last']> }) {
  const [all, setAll] = useState(false)
  const go = useRef<HTMLAnchorElement>(null)
  useEffect(() => go.current?.focus({ preventScroll: true }), [])
  const others = recents.list.filter((m) => m.id !== last.id), shown = all ? others : others.slice(0, SHOWN)
  return (
    <>
      <div className={`${wrap} grid gap-x-14 gap-y-12 pb-20 pt-6 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_340px]`}>
        <div className="min-w-0">
          <h1 className={h2}>Continue where you left off</h1>
          <a ref={go} {...to({ id: last.id })} className="home-dots mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-5 rounded-lg border border-line p-5 hover:border-muted sm:p-7">
            <span className="min-w-0 max-w-full">
              <span className="block truncate text-[28px] font-semibold leading-tight tracking-[-0.015em] sm:text-[34px]">{last.name || 'Untitled'}</span>
              <span className="mt-1.5 block text-muted">Edited <Ago time={last.updatedAt} />, {amount(last.count)}</span>
            </span>
            <span className={primary}>Continue <CornerDownLeft size={16} aria-hidden /></span>
          </a>

          {others.length > 0 && (
            <section aria-labelledby="recent" className="mt-12">
              <h2 id="recent" className={h3}>Recent canvases</h2>
              <ul className="mt-3 border-t border-line">
                {shown.map((m) => (
                  <li key={m.id} className="border-b border-line">
                    <a {...to({ id: m.id })} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-6 py-2.5 hover:bg-raised sm:grid-cols-[minmax(0,1fr)_7rem_8.5rem] sm:px-2">
                      <span className="truncate font-medium">{m.name || 'Untitled'}</span>
                      <span className="hidden text-right text-[13px] tabular-nums text-muted sm:block">{amount(m.count)}</span>
                      <span className="text-right text-[13px] text-muted"><Ago time={m.updatedAt} /></span>
                    </a>
                  </li>
                ))}
              </ul>
              {others.length > SHOWN && !all && (
                <button type="button" onClick={() => setAll(true)} className="mt-2 rounded py-2 text-[14px] text-muted hover:text-ink sm:px-2">
                  All canvases ({recents.list.length})
                </button>
              )}
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-10 lg:pt-[50px]">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
            <a {...to('new')} className={`${secondary} justify-center px-3 lg:justify-start lg:px-4`}><Plus size={16} aria-hidden /> New canvas</a>
            <OpenFile open={open} preload={preload} className={`${secondary} justify-center px-3 lg:justify-start lg:px-4`} />
          </div>
          <section aria-labelledby="templates">
            <h2 id="templates" className={h3}>Start from a template</h2>
            <ul className="mt-3 border-t border-line">
              {templates.map(([id, label]) => (
                <li key={id} className="border-b border-line">
                  <a {...to({ template: id })} className="block py-2.5 hover:bg-raised sm:px-2">{label}</a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <section aria-labelledby="about" className="border-t border-line pt-16">
        <div className={`${wrap} grid gap-x-14 gap-y-4 pb-10 md:grid-cols-2`}>
          <h2 id="about" className="text-[28px] font-semibold leading-tight tracking-[-0.015em]">Archboard is a system design canvas for software engineers</h2>
          <p className="max-w-[56ch] text-muted">
            Architecture with AWS, Azure and Google Cloud icons, database schemas with SQL import and export, REST APIs with OpenAPI import and
            export, frontend wireframes, and AI agents, RAG and harnesses.
          </p>
        </div>
        <Strip
          id="agent-harness" scale={0.62} center={0.35} to={to} caption="The agent harness template."
          alt="Agent harness: a user request passes an input guardrail into the agent loop, then a permission gate, tool registry and sandbox. System prompt, token budget, context window, state store and telemetry attach to the loop."
        />
      </section>
      <HowItWorks />
      <Keyboard />
      <Agents />
    </>
  )
}

const amount = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'element' : 'elements'}`

function Ago({ time }: { time: number }) {
  const d = new Date(time)
  return <time dateTime={d.toISOString()} title={d.toLocaleString()}>{ago(time)}</time>
}

/** The browser's own picker needs this very click, so the file is chosen here and the editor loads meanwhile. */
function OpenFile({ open, preload, className }: { open: Open; preload: () => unknown; className: string }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button
        type="button" className={className} onPointerEnter={preload} onFocus={preload}
        onClick={async () => {
          const { showOpenFilePicker: pick } = window as { showOpenFilePicker?: () => Promise<Handle[]> }
          if (!pick) return input.current!.click()
          // Rejects when the dialog is closed without a choice.
          const [file] = await pick.call(window).catch(() => [])
          if (file) void open({ file })
        }}
      >
        <FolderOpen size={16} aria-hidden /> Open file
      </button>
      <input
        ref={input} type="file" hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void open({ file })
        }}
      />
    </>
  )
}

// ---- without canvases: what this is ----

function Introduction({ failed, open, to, preload }: Parts & { failed?: boolean }) {
  return (
    <>
      <div className={`${wrap} grid items-end gap-x-14 gap-y-7 pb-12 pt-12 sm:pt-20 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:pb-16`}>
        <h1 className="text-[38px] font-semibold leading-[1.06] tracking-[-0.03em] sm:text-[54px] lg:text-[62px]">
          System design canvas for software engineers
        </h1>
        <div>
          <p className="max-w-[52ch] text-[17px] text-muted">
            Draw architecture, database schemas, REST APIs, wireframes and AI agents on one infinite canvas. It runs in your browser, with no
            account and no server.
          </p>
          {failed && <p className="mt-3 text-danger">The canvases stored in this browser could not be read. Reload the page to try again.</p>}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a {...to('new')} className={primary}>Open the canvas</a>
            <OpenFile open={open} preload={preload} className={secondary} />
          </div>
        </div>
      </div>
      <Strip
        id={SHOWCASE} scale={0.55} center={0.5} to={to} caption="An AI coding agent platform on AWS, drawn in Archboard."
        alt="AI coding agent platform on AWS: clients reach a session API through CloudFront and a load balancer; a queue feeds the agent orchestrator, which calls a model router, a permission gate, a tool registry with sandbox workers, and a code retrieval pipeline. Database tables and the REST API are drawn beside the services that own them."
      />

      <section aria-labelledby="design" className={`${wrap} pt-16 sm:pt-24`}>
        <h2 id="design" className="text-[30px] font-semibold leading-tight tracking-[-0.02em] sm:text-[36px]">What you can design</h2>

        <div className={`${columns} mt-10 border-t border-line pt-8`}>
          <Topic title="Architecture">
            Services, queues, caches and databases from a component library, plus the official AWS, Azure and Google Cloud icons. Arrows stay
            attached when you move things and route around what is in the way.
          </Topic>
          <Figure id="url-shortener" center={0.65} alt="URL shortener: a load balancer in front of a shorten service and a redirect service, with a key generator, links database, Redis cache and click stream." />
        </div>

        <div className="mt-16 border-t border-line pt-8">
          <div className={columns}>
            <Topic title="Database schemas">
              Tables with keys, types and constraints, and relations drawn from column to column. Paste <code>CREATE TABLE</code> statements to get the
              diagram, or export the diagram as SQL. PostgreSQL comes first; MySQL and SQLite dialects are tolerated.
            </Topic>
            <Code label="SQL exported from the orders table below">{sql}</Code>
          </div>
          <Figure className="mt-6" id="ecommerce-schema" alt="E-commerce schema: users, orders, order_items, products and payments, with crow’s foot relations between their columns." />
        </div>

        <div className="mt-16 border-t border-line pt-8">
          <Topic title="REST APIs" wide>
            Endpoints with methods, paths, summaries and example bodies, connected to the services behind them. Import an OpenAPI 3 file in JSON, or
            export your endpoints as OpenAPI 3.1.
          </Topic>
          <Figure className="mt-6" id="crud-rest-api" center={0.4} alt="Projects API with five endpoints between a web client, a projects service and PostgreSQL." />
        </div>

        <div className="mt-16 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-12 border-t border-line pt-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
          <div className="flex flex-col gap-6">
            <Topic title="AI agents, RAG and harnesses" wide>
              Agent loops, tools, guardrails, memory, retrieval and evaluators as components with their own settings. They describe a design; nothing runs.
            </Topic>
            <Figure grow id="basic-rag" alt="Basic RAG: documents are chunked, embedded and stored in a vector database; a query is embedded, matched and answered by a language model." />
          </div>
          <div className="flex flex-col gap-6">
            <Topic title="Frontend wireframes" wide>
              Browser frames, inputs, buttons and cards, next to the services they talk to.
            </Topic>
            <Figure grow id="login-wireframe" alt="Wireframe of a sign-in page in a browser window." />
          </div>
        </div>
      </section>

      <HowItWorks />
      <Keyboard />
      <Agents />

      <Section id="templates">
        <h2 id="templates" className={h2}>Start from a template</h2>
        <ul className="border-t border-line lg:border-t-0">
          {templates.map(([id, label, text]) => (
            <li key={id} className="border-b border-line first:lg:-mt-3">
              <a {...to({ template: id })} className="grid gap-x-6 py-3 hover:bg-raised sm:grid-cols-[15rem_minmax(0,1fr)] sm:px-3">
                <span className="font-medium">{label}</span>
                <span className="text-muted">{text}</span>
              </a>
            </li>
          ))}
        </ul>
      </Section>
    </>
  )
}

function Topic({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? 'grid gap-x-14 gap-y-2' : ''}>
      <h3 className="text-[20px] font-semibold leading-snug tracking-[-0.01em]">{title}</h3>
      <p className={`max-w-[62ch] text-muted ${wide ? '' : 'mt-2'}`}>{children}</p>
    </div>
  )
}

// ---- pictures ----

/** Files made by images.mjs. Never drawn so small that the text cannot be read: narrow screens scroll sideways instead. */
/** `center` is where a narrow screen starts, as a share of the width. */
function Drawing({ id, alt, scale, center, lazy }: { id: keyof typeof sizes; alt: string; scale: number; center?: number; lazy?: boolean }) {
  const [w, h] = sizes[id], box = useRef<HTMLDivElement>(null), [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const el = box.current!, watch = new ResizeObserver(() => setScrolls(el.scrollWidth > el.clientWidth + 1))
    if (center) el.scrollLeft = el.scrollWidth * center - el.clientWidth / 2
    watch.observe(el)
    return () => watch.disconnect()
  }, [center])
  // Set before the first paint and not changeable here, so one file is enough.
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  return (
    <div ref={box} className="overflow-x-auto" {...(scrolls && { tabIndex: 0, role: 'group', 'aria-label': 'Diagram, scrolls sideways' })}>
      <img
        src={`./home/${id}-${theme}.svg`} alt={alt} width={w} height={h} loading={lazy ? 'lazy' : undefined} decoding="async"
        className="mx-auto h-auto w-full" style={{ minWidth: Math.round(w * scale), maxWidth: Math.min(w, 1440) }}
      />
    </div>
  )
}

function Figure({ id, alt, center, className = '', grow }: { id: keyof typeof sizes; alt: string; center?: number; className?: string; grow?: boolean }) {
  return (
    <div className={`home-dots min-w-0 rounded-lg border border-line p-4 sm:p-6 ${grow ? 'flex flex-1 flex-col justify-center' : ''} ${className}`}>
      <Drawing id={id} alt={alt} scale={id === 'login-wireframe' ? 0.4 : 0.58} center={center} lazy />
    </div>
  )
}

function Strip({ to, id, caption, ...drawing }: Pick<Parts, 'to'> & { id: keyof typeof sizes; caption: string; alt: string; scale: number; center: number }) {
  return (
    <figure>
      <div className="home-dots border-y border-line px-4 py-8 sm:py-10">
        <Drawing id={id} {...drawing} />
      </div>
      <figcaption className={`${wrap} pt-3 text-[13px] text-muted`}>
        {caption} <a {...to({ template: id })} className={link}>Open it in the editor</a>
      </figcaption>
    </figure>
  )
}

function Code({ label, children }: { label: string; children: string }) {
  return (
    <figure className="min-w-0">
      <pre tabIndex={0} aria-label={label} className="overflow-x-auto rounded-lg border border-line bg-panel p-4 font-mono text-[13px] leading-[1.65]"><code>{children}</code></pre>
      <figcaption className="pt-2 text-[13px] text-muted">{label}</figcaption>
    </figure>
  )
}

// ---- shared sections ----

/** Heading on the left, content on the right. The heading carries `id`. */
function Section({ id, children }: { id: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className={`${wrap} mt-16 sm:mt-24`}>
      <div className={`${columns} border-t border-line pt-8`}>{children}</div>
    </section>
  )
}

const facts: [string, ReactNode][] = [
  ['In your browser', 'No account and no server. Canvases are saved automatically in this browser and stay there.'],
  ['Files on disk', 'In Chromium browsers, open and save real files and whole folders in place. Other browsers open files and save by download.'],
  ['Two formats', <>Readable <code>.archboard.json</code>, or compact binary <code>.archb</code>. Export images as PNG, JPG or SVG.</>],
  ['Share by link', <>Put a file in a public repository and open it with <code>?url=</code>. GitHub links work as they are.</>],
  ['Offline', 'Install it as an app, or just come back without a connection. Cloud icons are kept once you have opened their set.'],
]

function HowItWorks() {
  return (
    <Section id="how">
      <h2 id="how" className={h2}>How it works</h2>
      <dl className="space-y-5">
        {facts.map(([name, text]) => (
          <div key={name} className="grid gap-x-6 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="font-medium">{name}</dt>
            <dd className="max-w-[60ch] text-muted">{text}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

const mac = /Mac|iPhone|iPad/.test(navigator.platform)
const keycaps = (key: string) =>
  key.split('+').map((k) => (k === 'mod' ? (mac ? '⌘' : 'Ctrl') : k === 'shift' ? (mac ? '⇧' : 'Shift') : k.toUpperCase()))

function Keyboard() {
  return (
    <Section id="keys">
      <div>
        <h2 id="keys" className={h2}>Keyboard first</h2>
        <p className="mt-2 max-w-[44ch] text-muted">Tab moves between elements, Enter edits, arrow keys move. Every action is in the command palette.</p>
      </div>
      <dl className="grid gap-x-10 gap-y-3 sm:grid-cols-2">
        {shortcuts.map(([id, key, text]) => (
          <div key={id} className="flex items-baseline gap-4">
            <dt className="flex w-[5.5rem] shrink-0 gap-1">
              {keycaps(key).map((k) => <kbd key={k} className="min-w-[1.75rem] rounded border border-line bg-panel px-1.5 py-0.5 text-center font-mono text-[12px]">{k}</kbd>)}
            </dt>
            <dd className="text-muted">{text}</dd>
          </div>
        ))}
      </dl>
    </Section>
  )
}

function Agents() {
  return (
    <Section id="agents">
      <div>
        <h2 id="agents" className={h2}>AI agents can use it too</h2>
        <p className="mt-2 max-w-[48ch] text-muted">
          An agent that controls the browser can read and edit the open canvas with {tools.length} tools on <code>window.archboard</code>. Each edit is one
          undo step. Where a browser offers WebMCP, which is still experimental, the same tools are registered there.
        </p>
      </div>
      <div className="min-w-0">
        <Code label="Import a schema, arrange it, read it back">{agentCode}</Code>
        <ul aria-label="Tools" className="mt-5 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[13px] text-muted">
          {tools.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </div>
    </Section>
  )
}

function Footer() {
  return (
    <footer className="mt-16 sm:mt-24 border-t border-line py-8 text-[13px] text-muted">
      <div className={`${wrap} flex flex-wrap items-baseline justify-between gap-x-10 gap-y-3`}>
        <p className="max-w-[84ch]">
          AWS, Azure and Google Cloud icons and all product names are trademarks of their owners. Archboard is not affiliated with, sponsored by, or
          endorsed by them. <a href={`${REPO}/blob/main/public/clouds/NOTICE.md`} className={link}>Icon sources and terms</a>
        </p>
        <a href={REPO} className={link}>GitHub</a>
      </div>
    </footer>
  )
}
