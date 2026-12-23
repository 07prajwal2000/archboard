/** System-design node shape: compact card with category accent and distinct outlines for datastores, queues, and external systems. */
import { useRef, useState } from 'react'
import { updateElements } from '../core/commands'
import type { ShapeDef } from '../core/contracts'
import type { NodeElement, Style } from '../core/types'
import { Icon } from './icons'
import { dashArray, fitText, fontAnchor, fontFamily, measureText, resolveFill, resolveStroke } from './measure'

export type NodeOutline = 'card' | 'datastore' | 'queue' | 'external'
export type NodeAccent = 'accent' | 'ink' | 'muted' | 'danger'

export interface NodeKindAppearance {
  icon: string
  outline: NodeOutline
  accent: NodeAccent
  category: string
}

const DATASTORE_KINDS = new Set([
  'database', 'postgres', 'mysql', 'mariadb', 'sqlite', 'mongodb', 'redis', 'cassandra',
  'elasticsearch', 'opensearch', 'clickhouse', 'snowflake', 'bigquery', 'duckdb', 'neo4j',
  'influxdb', 'timescale', 'cockroachdb', 'planetscale', 'turso', 'supabase', 'dynamodb',
  'cache', 'datastore', 'state-store', 'memory', 'short-term-memory', 'long-term-memory',
  'vector-store', 'pinecone', 'qdrant', 'weaviate', 'milvus', 'chroma',
  'storage', 'object-storage', 's3', 'blob-storage', 'file-storage', 'cdn-cache', 'data-warehouse',
  'data-lake', 'minio', 'backblaze', 'cloudinary', 'document-source',
])

const QUEUE_KINDS = new Set([
  'queue', 'message-queue', 'topic', 'stream', 'event-bus', 'event-stream', 'pubsub',
  'kafka', 'rabbitmq', 'nats', 'pulsar', 'celery', 'sqs', 'sns', 'kinesis', 'dead-letter-queue',
  'webhook', 'worker-queue', 'task-queue', 'broker', 'handoff',
])

const EXTERNAL_KINDS = new Set([
  'external', 'third-party', 'saas', 'stripe', 'paypal', 'resend', 'sendgrid', 'twilio',
  'slack', 'discord', 'github', 'notion', 'linear', 'jira', 'confluence', 'figma', 'shopify',
  'auth0', 'okta', 'clerk', 'payment-provider', 'email-provider', 'sms-provider',
  'oauth-provider', 'external-api', 'partner-api', 'webhook-target',
])

const SECURITY_KINDS = new Set([
  'security', 'firewall', 'waf', 'iam', 'auth', 'auth-service', 'oauth', 'oidc', 'keycloak',
  'vault', 'secrets', 'kms', 'certificate', 'rate-limiter', 'guardrail', 'permission-gate',
  'human-approval', 'evaluator', 'policy-engine', 'network-acl', 'security-group',
])

const OBSERVABILITY_KINDS = new Set([
  'observability', 'metrics', 'logs', 'tracing', 'telemetry', 'trace', 'alerting',
  'prometheus', 'grafana', 'datadog', 'sentry', 'opentelemetry', 'jaeger', 'kibana',
  'newrelic', 'splunk', 'pagerduty', 'elastic', 'logstash', 'fluentd', 'health-check',
  'system-prompt', 'token-budget', 'retry-policy', 'compaction', 'hooks',
])

const KIND_ICONS: Record<string, string> = {
  service: 'lucide:server',
  microservice: 'lucide:boxes',
  worker: 'lucide:cog',
  serverless: 'lucide:zap',
  function: 'lucide:zap',
  container: 'lucide:container',
  vm: 'lucide:cpu',
  cron: 'lucide:clock',
  gateway: 'lucide:route',
  'api-gateway': 'lucide:route',
  'load-balancer': 'lucide:scale',
  cdn: 'lucide:globe',
  dns: 'lucide:compass',
  'reverse-proxy': 'lucide:split',
  vpc: 'lucide:network',
  'nat-gateway': 'lucide:arrow-up-from-line',
  'nat64-gateway': 'lucide:arrow-right-from-line',
  'internet-gateway': 'lucide:door-open',
  'egress-only-gateway': 'lucide:log-out',
  'route-table': 'lucide:milestone',
  'network-acl': 'lucide:list-filter',
  'security-group': 'lucide:brick-wall-shield',
  'public-ip': 'lucide:map-pin',
  'vpn-gateway': 'lucide:globe-lock',
  'network-peering': 'lucide:cable',
  'private-endpoint': 'lucide:ethernet-port',
  ingress: 'lucide:arrow-left-right',
  mesh: 'lucide:waypoints',
  database: 'lucide:database',
  cache: 'lucide:database-zap',
  'data-warehouse': 'lucide:database-backup',
  'search-index': 'lucide:database-search',
  queue: 'lucide:list-ordered',
  topic: 'lucide:radio',
  'event-bus': 'lucide:share-2',
  pubsub: 'lucide:megaphone',
  stream: 'lucide:activity',
  'object-storage': 'lucide:hard-drive',
  'file-storage': 'lucide:folder',
  archive: 'lucide:archive',
  security: 'lucide:shield',
  waf: 'lucide:shield-alert',
  auth: 'lucide:shield-check',
  iam: 'lucide:shield-user',
  vault: 'lucide:lock',
  'rate-limiter': 'lucide:gauge',
  observability: 'lucide:radar',
  metrics: 'lucide:line-chart',
  logs: 'lucide:scroll-text',
  tracing: 'lucide:git-branch',
  alerting: 'lucide:bell',
  browser: 'lucide:monitor',
  mobile: 'lucide:smartphone',
  desktop: 'lucide:laptop',
  user: 'lucide:user',
  users: 'lucide:users',
  external: 'lucide:external-link',
  'third-party': 'lucide:building-2',
  llm: 'lucide:brain',
  'embedding-model': 'lucide:sparkles',
  reranker: 'lucide:sliders-horizontal',
  vision: 'lucide:eye',
  speech: 'lucide:mic',
  'fine-tuned-model': 'lucide:flask-conical',
  'model-router': 'lucide:signpost',
  'document-source': 'lucide:files',
  loader: 'lucide:file-input',
  chunker: 'lucide:scissors',
  embedder: 'lucide:sparkles',
  'vector-store': 'lucide:database-search',
  'hybrid-retriever': 'lucide:text-search',
  'context-builder': 'lucide:layers',
  citations: 'lucide:quote',
  agent: 'lucide:bot',
  orchestrator: 'lucide:workflow',
  'sub-agent': 'lucide:bot-message-square',
  planner: 'lucide:list-checks',
  tool: 'lucide:wrench',
  'mcp-server': 'si:modelcontextprotocol',
  'short-term-memory': 'lucide:history',
  'long-term-memory': 'lucide:library',
  handoff: 'lucide:handshake',
  'human-approval': 'lucide:user-check',
  'agent-loop': 'lucide:repeat',
  'system-prompt': 'lucide:message-square-text',
  'context-window': 'lucide:panel-left',
  compaction: 'lucide:combine',
  'tool-registry': 'lucide:blocks',
  sandbox: 'lucide:box',
  'permission-gate': 'lucide:shield-ban',
  hooks: 'lucide:plug',
  skills: 'lucide:puzzle',
  'state-store': 'lucide:database',
  evaluator: 'lucide:clipboard-check',
  guardrail: 'lucide:shield-alert',
  'trace-telemetry': 'lucide:activity',
  'token-budget': 'lucide:coins',
  'retry-policy': 'lucide:rotate-ccw',
}

export function getNodeAppearance(kind: string): NodeKindAppearance {
  const k = kind.toLowerCase()
  const outline: NodeOutline = DATASTORE_KINDS.has(k)
    ? 'datastore'
    : QUEUE_KINDS.has(k)
      ? 'queue'
      : EXTERNAL_KINDS.has(k)
        ? 'external'
        : 'card'
  const accent: NodeAccent = SECURITY_KINDS.has(k)
    ? 'danger'
    : OBSERVABILITY_KINDS.has(k) || EXTERNAL_KINDS.has(k)
      ? 'muted'
      : DATASTORE_KINDS.has(k)
        ? 'ink'
        : 'accent'
  return {
    icon: KIND_ICONS[k] ?? 'lucide:server',
    outline,
    accent,
    category: outline,
  }
}

function accentColor(accent: NodeAccent): string {
  if (accent === 'danger') return 'var(--color-danger)'
  if (accent === 'muted') return 'var(--color-muted)'
  if (accent === 'ink') return 'var(--color-ink)'
  return 'var(--color-accent)'
}

function secondaryLine(el: NodeElement): { text: string; mono: boolean } {
  if (el.subtitle) return { text: el.subtitle, mono: false }
  const entries = Object.entries(el.props).filter(([, v]) => v !== '')
  if (!entries.length) return { text: '', mono: false }
  const preview = entries
    .slice(0, 2)
    .map(([k, v]) => (k === 'model' || k === 'runtime' || k === 'engine' ? v : `${k}=${v}`))
    .join(' · ')
  return { text: preview, mono: true }
}

const MIN_W = 168
const MIN_H_CARD = 56
const MIN_H_DATASTORE = 66
const ICON_BOX = 30
/** `file:` artwork (vendor or user image) is drawn bare and larger than the tinted built-in tile. */
const ART_BOX = 38
const PAD_LEFT = 12
const PAD_RIGHT = 12
const GAP = 10
const CYL_RY = 6

// Stored alignment always wins at render time, so "left unless the user chose otherwise" is decided when a node is
// created: every creation path writes this. It stays apart from the shared style default, which is centered.
let newNodeAlign: Style['align'] = 'left'
export const nodeAlign = () => newNodeAlign
export const setNodeAlign = (align: Style['align']) => { newNodeAlign = align }

const iconBox = (iconId: string) => (iconId.startsWith('file:') ? ART_BOX : ICON_BOX)

/** The title follows the chosen size with no ceiling; the box grows to hold it. */
function textSizes(el: NodeElement) {
  const titleSize = Math.max(8, el.style.fontSize)
  return { titleSize, subSize: Math.max(8, titleSize * 0.82) }
}

export function nodeMinSize(el: NodeElement): { w: number; h: number } {
  const { outline, icon } = getNodeAppearance(el.kind)
  const box = iconBox(el.icon ?? icon)
  const { titleSize, subSize } = textSizes(el)
  const sub = secondaryLine(el)
  const titleW = measureText(el.text || 'Node', titleSize, el.style.font, 600)
  const subW = sub.text ? measureText(sub.text, subSize, sub.mono ? 'mono' : 'sans', 400) : 0
  const extraRight = outline === 'queue' ? 14 : outline === 'external' ? 12 : 4
  const contentW = PAD_LEFT + box + GAP + Math.max(titleW, subW) + PAD_RIGHT + extraRight
  const baseH = outline === 'datastore' ? MIN_H_DATASTORE : MIN_H_CARD
  const linesH = titleSize * 1.25 + (sub.text ? 3 + subSize * 1.25 : 0)
  const vPad = outline === 'datastore' ? CYL_RY * 2 + 16 : 16
  return {
    w: Math.ceil(Math.max(MIN_W, contentW)),
    h: Math.ceil(Math.max(baseH, linesH + vPad)),
  }
}

function NodeEditor({ el, onDone }: { el: NodeElement; onDone: () => void }) {
  const [newKey, setNewKey] = useState('')
  const [newVal, setNewVal] = useState('')
  const titleRef = useRef<HTMLInputElement>(null)
  const propEntries = Object.entries(el.props)

  const patch = (next: Partial<NodeElement>) => {
    const merged = { ...el, ...next }
    const min = nodeMinSize(merged)
    updateElements({ [el.id]: { ...next, w: Math.max(el.w, min.w), h: Math.max(el.h, min.h) } })
  }

  const commitProp = () => {
    const k = newKey.trim()
    if (!k) return
    patch({ props: { ...el.props, [k]: newVal } })
    setNewKey('')
    setNewVal('')
  }

  return (
    <div
      className="flex flex-col gap-1.5 rounded border border-accent bg-panel p-2 text-ink shadow-sm"
      style={{ minWidth: Math.max(el.w, 220) }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          onDone()
        }
      }}
    >
      <input
        ref={titleRef}
        autoFocus
        aria-label="Node label"
        className="w-full rounded border border-line bg-raised px-1.5 py-1 text-[12px] font-semibold text-ink outline-none focus:border-accent"
        value={el.text}
        onChange={(e) => patch({ text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onDone()
          }
        }}
      />
      <input
        aria-label="Node subtitle"
        placeholder="Subtitle"
        className="w-full rounded border border-line bg-canvas px-1.5 py-0.5 text-[11px] text-muted outline-none focus:border-accent focus:text-ink"
        value={el.subtitle}
        onChange={(e) => patch({ subtitle: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onDone()
          }
        }}
      />
      {propEntries.length > 0 && (
        <div className="mt-0.5 flex flex-col gap-1 border-t border-line pt-1.5">
          {propEntries.map(([k, v]) => (
            <div key={k} className="flex items-center gap-1">
              <span className="w-20 shrink-0 truncate font-mono text-[10px] text-muted" title={k}>{k}</span>
              <input
                aria-label={`Property ${k}`}
                className="min-w-0 flex-1 rounded border border-line bg-canvas px-1 py-0.5 font-mono text-[10px] text-ink outline-none focus:border-accent"
                value={v}
                onChange={(e) => patch({ props: { ...el.props, [k]: e.target.value } })}
              />
              <button
                type="button"
                aria-label={`Remove property ${k}`}
                className="rounded px-1 text-[11px] text-muted hover:bg-raised hover:text-danger"
                onClick={() => {
                  const next = { ...el.props }
                  delete next[k]
                  patch({ props: next })
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-1 border-t border-line pt-1.5">
        <input
          aria-label="New property key"
          placeholder="key"
          className="w-20 shrink-0 rounded border border-line bg-canvas px-1 py-0.5 font-mono text-[10px] text-ink outline-none focus:border-accent"
          value={newKey}
          onChange={(e) => setNewKey(e.target.value)}
        />
        <input
          aria-label="New property value"
          placeholder="value"
          className="min-w-0 flex-1 rounded border border-line bg-canvas px-1 py-0.5 font-mono text-[10px] text-ink outline-none focus:border-accent"
          value={newVal}
          onChange={(e) => setNewVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commitProp()
            }
          }}
        />
        <button
          type="button"
          className="rounded border border-line bg-raised px-1.5 py-0.5 text-[10px] text-ink hover:border-accent"
          onClick={commitProp}
        >
          +
        </button>
        <button
          type="button"
          className="rounded bg-accent px-1.5 py-0.5 text-[10px] text-panel"
          onClick={onDone}
        >
          Done
        </button>
      </div>
    </div>
  )
}

export const nodeShape: ShapeDef<NodeElement> = {
  minSize: nodeMinSize,
  Editor: NodeEditor,
  Render({ el }) {
    const min = nodeMinSize(el)
    const w = Math.max(el.w, min.w)
    const h = Math.max(el.h, min.h)
    const appearance = getNodeAppearance(el.kind)
    const { outline } = appearance
    const iconId = el.icon ?? appearance.icon
    const accent = accentColor(appearance.accent)
    const stroke = resolveStroke(el.style, 'var(--color-ink)')
    const strokeIsAuto = el.style.stroke === 'auto'
    const fill = resolveFill(el.style, 'var(--color-panel)')
    const sw = Math.max(0.75, el.style.strokeWidth)
    const effectiveDash = outline === 'external' && el.style.dash === 'solid'
      ? '4 3'
      : dashArray(el.style.dash, sw)
    const r = Math.min(Math.max(0, el.style.radius), 12)
    const strokeOpacity = strokeIsAuto ? 0.52 : 1

    const { titleSize, subSize } = textSizes(el)
    const sub = secondaryLine(el)
    const bodyTop = outline === 'datastore' ? CYL_RY + 2 : 0
    const bodyH = outline === 'datastore' ? h - CYL_RY - 2 : h
    const midY = bodyTop + bodyH / 2
    const box = iconBox(iconId)
    const bare = box === ART_BOX
    const iconX = PAD_LEFT
    const iconY = midY - box / 2
    const textLeft = PAD_LEFT + box + GAP
    const rightPad = outline === 'queue' ? PAD_RIGHT + 14 : outline === 'external' ? PAD_RIGHT + 12 : PAD_RIGHT
    const maxTextW = Math.max(20, w - textLeft - rightPad)

    const anchor = fontAnchor(el.style.align)
    const textX = el.style.align === 'center'
      ? textLeft + maxTextW / 2
      : el.style.align === 'right'
        ? textLeft + maxTextW
        : textLeft

    const titleText = fitText(el.text || 'Node', maxTextW, titleSize, el.style.font, 600)
    const subText = sub.text ? fitText(sub.text, maxTextW, subSize, sub.mono ? 'mono' : 'sans', 400) : ''
    const totalTextH = titleSize * 1.2 + (subText ? 2 + subSize * 1.2 : 0)
    const titleY = midY - totalTextH / 2 + titleSize * 0.92
    const subY = titleY + subSize * 1.25

    const rx = Math.max(1, w / 2)
    const capX = Math.max(8, Math.min(12, h * 0.2))
    const cut = 8
    const externalPts = `${cut},0 ${w - cut},0 ${w},${cut} ${w},${h - cut} ${w - cut},${h} ${cut},${h} 0,${h - cut} 0,${cut}`

    return (
      <g opacity={el.style.opacity}>
        {outline === 'datastore' && (
          <g>
            <path
              d={`M 0,${CYL_RY} A ${rx},${CYL_RY} 0 0 1 ${w},${CYL_RY} L ${w},${h - CYL_RY} A ${rx},${CYL_RY} 0 0 1 0,${h - CYL_RY} Z`}
              fill={fill}
              stroke={stroke}
              strokeOpacity={strokeOpacity}
              strokeWidth={sw}
              strokeDasharray={effectiveDash}
            />
            <path
              d={`M 0,${CYL_RY} A ${rx},${CYL_RY} 0 0 0 ${w},${CYL_RY}`}
              fill="none"
              stroke={stroke}
              strokeOpacity={strokeOpacity * 0.8}
              strokeWidth={Math.max(0.75, sw * 0.85)}
            />
            <path
              d={`M 2,${CYL_RY + 1} A ${rx - 2},${CYL_RY - 1} 0 0 1 ${w - 2},${CYL_RY + 1} A ${rx - 2},${CYL_RY - 1} 0 0 1 2,${CYL_RY + 1} Z`}
              fill={accent}
              fillOpacity={0.07}
            />
          </g>
        )}

        {outline === 'queue' && (
          <g>
            <path
              d={`M ${capX},0 L ${w - capX},0 A ${capX},${h / 2} 0 0 1 ${w - capX},${h} L ${capX},${h} A ${capX},${h / 2} 0 0 1 ${capX},0 Z`}
              fill={fill}
              stroke={stroke}
              strokeOpacity={strokeOpacity}
              strokeWidth={sw}
              strokeDasharray={effectiveDash}
            />
            <ellipse
              cx={w - capX}
              cy={h / 2}
              rx={capX}
              ry={h / 2}
              fill={accent}
              fillOpacity={0.08}
              stroke={stroke}
              strokeOpacity={strokeOpacity * 0.85}
              strokeWidth={Math.max(0.75, sw * 0.85)}
            />
            <line
              x1={w - capX - 8}
              y1={h * 0.28}
              x2={w - capX - 8}
              y2={h * 0.72}
              stroke={accent}
              strokeOpacity={0.45}
              strokeWidth={1.25}
            />
          </g>
        )}

        {outline === 'external' && (
          <g>
            <polygon
              points={externalPts}
              fill={fill}
              stroke={stroke}
              strokeOpacity={strokeOpacity}
              strokeWidth={sw}
              strokeDasharray={effectiveDash}
            />
            <path
              d={`M ${w - 15},9 L ${w - 9},9 L ${w - 9},15 M ${w - 15},15 L ${w - 9},9`}
              fill="none"
              stroke="var(--color-muted)"
              strokeWidth={1.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {outline === 'card' && (
          <g>
            <rect
              x={0}
              y={0}
              width={w}
              height={h}
              rx={r}
              ry={r}
              fill={fill}
              stroke={stroke}
              strokeOpacity={strokeOpacity}
              strokeWidth={sw}
              strokeDasharray={effectiveDash}
            />
            <rect
              x={0}
              y={Math.min(8, r + 2)}
              width={3}
              height={Math.max(12, h - Math.min(16, (r + 2) * 2))}
              rx={1.5}
              fill={accent}
              fillOpacity={appearance.accent === 'muted' ? 0.55 : 0.9}
            />
          </g>
        )}

        {bare ? (
          <Icon id={iconId} size={ART_BOX} x={iconX} y={iconY} />
        ) : (
          <>
            <rect
              x={iconX}
              y={iconY}
              width={ICON_BOX}
              height={ICON_BOX}
              rx={5}
              fill={appearance.accent === 'accent' ? 'var(--color-accent-soft)' : 'var(--color-raised)'}
              stroke="var(--color-line)"
              strokeWidth={1}
            />
            <Icon
              id={iconId}
              size={16}
              x={iconX + (ICON_BOX - 16) / 2}
              y={iconY + (ICON_BOX - 16) / 2}
              color={appearance.accent === 'muted' ? 'var(--color-muted)' : accent}
            />
          </>
        )}

        <text
          x={textX}
          y={titleY}
          textAnchor={anchor}
          fontFamily={fontFamily(el.style.font)}
          fontSize={titleSize}
          fontWeight={600}
          fill="var(--color-ink)"
        >
          {titleText}
        </text>

        {subText && (
          <text
            x={textX}
            y={subY}
            textAnchor={anchor}
            fontFamily={sub.mono ? fontFamily('mono') : fontFamily('sans')}
            fontSize={subSize}
            fill="var(--color-muted)"
          >
            {subText}
          </text>
        )}
      </g>
    )
  },
}
