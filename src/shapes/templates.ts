/** Pre-built system design, schema, API, wireframe, RAG, agent, and harness templates with bound arrows. */
import type { ElementInput } from '../core/commands'
import type { ArrowHead, Column, Endpoint, Point } from '../core/types'
import { apiMinSize } from './api'
import { nodeMinSize } from './node'
import { tableMinSize } from './table'

export interface Template {
  id: string
  label: string
  description: string
  create: () => ElementInput[]
}

const dummyStyle = {
  stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid' as const, opacity: 1,
  radius: 6, fontSize: 13, font: 'sans' as const, align: 'left' as const,
}

/** Places a node centered on (cx, cy) so rows of cards and taller datastores share straight horizontal/vertical lines. */
function nc(
  id: string,
  cx: number,
  cy: number,
  kind: string,
  text: string,
  subtitle = '',
  icon: string | null = null,
  props: Record<string, string> = {},
  wOverride?: number,
): ElementInput {
  const min = nodeMinSize({
    id, type: 'node', x: 0, y: 0, w: wOverride ?? 180, h: 58, angle: 0, groupIds: [], locked: false, frameId: null,
    style: dummyStyle, kind, text, subtitle, icon, props,
  })
  const w = wOverride ?? Math.max(180, min.w)
  const h = min.h
  return {
    id, type: 'node',
    x: Math.round(cx - w / 2),
    y: Math.round(cy - h / 2),
    w, h, kind, text, subtitle, icon, props,
    style: { align: 'left', fontSize: 13 },
  }
}

function edge(
  from: string,
  to: string,
  opts: {
    text?: string
    fromAnchor?: Point
    toAnchor?: Point
    fromPort?: string
    toPort?: string
    startHead?: ArrowHead
    endHead?: ArrowHead
    routing?: 'straight' | 'elbow' | 'curve'
    dash?: 'solid' | 'dashed' | 'dotted'
  } = {},
): ElementInput {
  return {
    type: 'arrow',
    routing: opts.routing ?? 'elbow',
    start: { elementId: from, anchor: opts.fromAnchor ?? [1, 0.5], ...(opts.fromPort ? { portId: opts.fromPort } : {}) },
    end: { elementId: to, anchor: opts.toAnchor ?? [0, 0.5], ...(opts.toPort ? { portId: opts.toPort } : {}) },
    startHead: opts.startHead ?? 'none',
    endHead: opts.endHead ?? 'arrow',
    text: opts.text ?? '',
    ...(opts.dash ? { style: { dash: opts.dash } } : {}),
  }
}

function tbl(id: string, x: number, y: number, name: string, columns: Column[]): ElementInput {
  const min = tableMinSize({
    id, type: 'table', x, y, w: 240, h: 0, angle: 0, groupIds: [], locked: false, frameId: null,
    style: dummyStyle, name, columns,
  })
  return { id, type: 'table', x, y, w: Math.max(256, min.w), h: min.h, name, columns }
}

function apiBox(id: string, x: number, y: number, name: string, baseUrl: string, endpoints: Endpoint[]): ElementInput {
  const min = apiMinSize({
    id, type: 'api', x, y, w: 340, h: 0, angle: 0, groupIds: [], locked: false, frameId: null,
    style: dummyStyle, name, baseUrl, endpoints,
  })
  return { id, type: 'api', x, y, w: Math.max(410, min.w), h: min.h, name, baseUrl, endpoints }
}

function ui(
  id: string,
  kind: string,
  x: number,
  y: number,
  w: number,
  h: number,
  text = '',
  props: Record<string, string> = {},
): ElementInput {
  return { id, type: 'ui', kind, x, y, w, h, text, props }
}

const col = (id: string, name: string, dataType: string, f?: Partial<Pick<Column, 'pk' | 'fk' | 'unique' | 'nullable'>>): Column => ({
  id, name, dataType,
  pk: f?.pk ?? false, fk: f?.fk ?? false, unique: f?.unique ?? false, nullable: f?.nullable ?? false,
})

const ep = (id: string, method: Endpoint['method'], path: string, summary: string, request = '', response = ''): Endpoint => ({
  id, method, path, summary, request, response,
})

export const templates: Template[] = [
  {
    id: 'three-tier',
    label: 'Three-tier web app',
    description: 'CDN, web tier, API service, cache, and primary database.',
    create: () => [
      { id: 'f_app', type: 'frame', x: 250, y: 40, w: 1090, h: 320, name: 'Application VPC' },
      nc('client', 100, 200, 'browser', 'Web Client', 'React SPA', 'lucide:monitor'),
      nc('cdn', 390, 200, 'cdn', 'CDN / Edge', 'Static assets', 'si:cloudflare'),
      nc('web', 680, 200, 'load-balancer', 'Load Balancer', 'TLS + routing', 'lucide:scale'),
      nc('api', 970, 200, 'service', 'API Server', 'Node / Go', 'lucide:server'),
      nc('cache', 1240, 120, 'redis', 'Redis Cache', 'Sessions & hot reads', 'si:redis'),
      nc('db', 1240, 280, 'postgres', 'PostgreSQL', 'Primary OLTP', 'si:postgresql'),
      edge('client', 'cdn', { text: 'HTTPS' }),
      edge('cdn', 'web'),
      edge('web', 'api'),
      edge('api', 'cache', { fromAnchor: [1, 0.3], text: 'read-through' }),
      edge('api', 'db', { fromAnchor: [1, 0.7], text: 'SQL' }),
    ],
  },
  {
    id: 'microservices',
    label: 'Microservices with gateway & queue',
    description: 'API gateway routing to domain services with async event queue.',
    create: () => [
      nc('client', 100, 220, 'mobile', 'Clients', 'Web & mobile', 'lucide:smartphone'),
      nc('auth', 390, 76, 'auth', 'Auth Service', 'OIDC / JWT', 'lucide:shield-check'),
      nc('gw', 390, 220, 'api-gateway', 'API Gateway', 'Auth & rate limit', 'lucide:route'),
      nc('users', 690, 76, 'microservice', 'Users Service', 'Profiles & roles', 'lucide:boxes'),
      nc('orders', 690, 220, 'microservice', 'Orders Service', 'Checkout flow', 'lucide:boxes'),
      nc('billing', 690, 364, 'microservice', 'Billing Service', 'Invoices', 'lucide:boxes'),
      nc('queue', 990, 220, 'kafka', 'Order Events', 'Kafka topic', 'si:apachekafka'),
      nc('notify', 1290, 140, 'worker', 'Notification Worker', 'Email / push', 'lucide:cog'),
      nc('analytics', 1290, 300, 'clickhouse', 'Analytics DB', 'ClickHouse', 'si:clickhouse'),
      edge('client', 'gw', { text: 'REST' }),
      edge('gw', 'auth', { fromAnchor: [0.5, 0], toAnchor: [0.5, 1], text: 'verify' }),
      edge('gw', 'users', { fromAnchor: [1, 0.25] }),
      edge('gw', 'orders', { fromAnchor: [1, 0.5] }),
      edge('gw', 'billing', { fromAnchor: [1, 0.75] }),
      edge('orders', 'queue', { text: 'publish' }),
      edge('queue', 'notify', { fromAnchor: [1, 0.3] }),
      edge('queue', 'analytics', { fromAnchor: [1, 0.7] }),
    ],
  },
  {
    id: 'event-driven-cqrs',
    label: 'Event-driven / CQRS',
    description: 'Separate command write path, event stream, and read projections.',
    create: () => [
      nc('cmd_api', 100, 90, 'service', 'Command API', 'Validates writes', 'lucide:server'),
      nc('write_db', 390, 90, 'postgres', 'Write Store', 'Append-only log', 'si:postgresql'),
      nc('bus', 680, 90, 'event-bus', 'Event Bus', 'Domain events', 'si:apachekafka'),
      nc('projector', 970, 90, 'worker', 'Projector', 'Builds read models', 'lucide:cog'),
      nc('read_db', 1260, 90, 'elasticsearch', 'Read Model', 'Search & views', 'si:elasticsearch'),
      nc('dlq', 680, 250, 'dead-letter-queue', 'DLQ', 'Poison events', 'lucide:inbox'),
      nc('consumer', 970, 250, 'worker', 'Saga Worker', 'Side effects', 'lucide:cog'),
      nc('query_api', 1260, 250, 'service', 'Query API', 'Low-latency reads', 'lucide:server'),
      edge('cmd_api', 'write_db', { text: 'tx' }),
      edge('write_db', 'bus', { text: 'outbox' }),
      edge('bus', 'projector'),
      edge('projector', 'read_db', { text: 'upsert' }),
      edge('bus', 'dlq', { fromAnchor: [0.5, 1], toAnchor: [0.5, 0], dash: 'dashed', text: 'failed' }),
      edge('bus', 'consumer', { fromAnchor: [1, 0.75], toAnchor: [0, 0.5] }),
      edge('query_api', 'read_db', { fromAnchor: [0.5, 0], toAnchor: [0.5, 1], text: 'query' }),
    ],
  },
  {
    id: 'url-shortener',
    label: 'URL shortener',
    description: 'Write path with key generator and fast cache-backed redirect path.',
    create: () => [
      nc('user', 100, 275, 'user', 'User', 'Browser', 'lucide:user'),
      nc('lb', 390, 275, 'load-balancer', 'Load Balancer', 'HTTPS', 'lucide:scale'),
      nc('keygen', 690, 60, 'worker', 'Key Generator', 'Base62 ranges', 'lucide:key-round'),
      nc('write', 690, 200, 'service', 'Shorten Service', 'POST /links', 'lucide:server'),
      nc('read', 690, 350, 'service', 'Redirect Service', 'GET /:code (302)', 'lucide:server'),
      nc('analytics', 690, 490, 'queue', 'Click Stream', 'Async hit logs', 'lucide:activity'),
      nc('db', 990, 200, 'postgres', 'Links DB', 'code → target_url', 'si:postgresql'),
      nc('cache', 990, 350, 'redis', 'Redis Cache', 'Hot short codes', 'si:redis'),
      edge('user', 'lb'),
      edge('lb', 'write', { fromAnchor: [1, 0.3], text: 'POST' }),
      edge('lb', 'read', { fromAnchor: [1, 0.7], text: 'GET' }),
      edge('write', 'keygen', { fromAnchor: [0.5, 0], toAnchor: [0.5, 1], text: 'lease' }),
      edge('write', 'db', { text: 'insert' }),
      edge('read', 'cache', { text: 'hit' }),
      edge('cache', 'db', { fromAnchor: [0.5, 0], toAnchor: [0.5, 1], text: 'miss' }),
      edge('read', 'analytics', { fromAnchor: [0.5, 1], toAnchor: [0.5, 0], dash: 'dashed', text: 'async' }),
    ],
  },
  {
    id: 'ecommerce-schema',
    label: 'E-commerce schema',
    description: 'Relational tables with foreign-key arrows pinned to columns and crow’s foot heads.',
    create: () => [
      tbl('t_users', 40, 40, 'users', [
        col('u_id', 'id', 'uuid', { pk: true }),
        col('u_email', 'email', 'text', { unique: true }),
        col('u_name', 'full_name', 'text'),
        col('u_created', 'created_at', 'timestamptz'),
      ]),
      tbl('t_orders', 420, 40, 'orders', [
        col('o_id', 'id', 'uuid', { pk: true }),
        col('o_user', 'user_id', 'uuid', { fk: true }),
        col('o_status', 'status', 'text'),
        col('o_total', 'total_cents', 'integer'),
        col('o_created', 'created_at', 'timestamptz'),
      ]),
      tbl('t_items', 810, 40, 'order_items', [
        col('i_id', 'id', 'uuid', { pk: true }),
        col('i_order', 'order_id', 'uuid', { fk: true }),
        col('i_product', 'product_id', 'uuid', { fk: true }),
        col('i_qty', 'quantity', 'integer'),
        col('i_price', 'unit_cents', 'integer'),
      ]),
      tbl('t_products', 1190, 40, 'products', [
        col('p_id', 'id', 'uuid', { pk: true }),
        col('p_sku', 'sku', 'text', { unique: true }),
        col('p_title', 'title', 'text'),
        col('p_price', 'price_cents', 'integer'),
        col('p_stock', 'stock', 'integer', { nullable: true }),
      ]),
      tbl('t_payments', 810, 270, 'payments', [
        col('pay_id', 'id', 'uuid', { pk: true }),
        col('pay_order', 'order_id', 'uuid', { fk: true }),
        col('pay_provider', 'provider_ref', 'text', { unique: true }),
        col('pay_state', 'status', 'text'),
      ]),
      edge('t_users', 't_orders', { fromPort: 'u_id', toPort: 'o_user', startHead: 'one', endHead: 'zero-many' }),
      edge('t_orders', 't_items', { fromPort: 'o_id', toPort: 'i_order', startHead: 'one', endHead: 'many' }),
      edge('t_products', 't_items', { fromPort: 'p_id', toPort: 'i_product', fromAnchor: [0, 0.5], toAnchor: [1, 0.5], startHead: 'one', endHead: 'zero-many' }),
      edge('t_orders', 't_payments', { fromPort: 'o_id', toPort: 'pay_order', startHead: 'one', endHead: 'zero-one' }),
    ],
  },
  {
    id: 'crud-rest-api',
    label: 'CRUD REST API',
    description: 'Client, resource API with request/response bodies, service, and DB.',
    create: () => {
      // Align client, Projects Service, and DB horizontally with the POST endpoint port (row 1: 44 + 30 + 15 = 89).
      const apiY = 60
      const postPortCy = apiY + 44 + 30 + 15
      return [
        nc('client', 100, postPortCy, 'browser', 'Web Client', 'fetch / SWR', 'lucide:monitor'),
        apiBox('api', 290, apiY, 'Projects API', 'https://api.example.com/v1', [
          ep('e1', 'GET', '/projects', 'List projects', '', '{ "items": [{ "id", "name" }] }'),
          ep('e2', 'POST', '/projects', 'Create project', '{ "name": "string" }', '{ "id": "uuid" }'),
          ep('e3', 'GET', '/projects/:id', 'Get project'),
          ep('e4', 'PATCH', '/projects/:id', 'Update project', '{ "name?": "string" }', '{ "updated": true }'),
          ep('e5', 'DELETE', '/projects/:id', 'Delete project'),
        ]),
        nc('svc', 910, postPortCy, 'service', 'Projects Service', 'Validation & auth', 'lucide:server'),
        nc('db', 1190, postPortCy, 'postgres', 'PostgreSQL', 'projects table', 'si:postgresql'),
        edge('client', 'api', { toPort: 'e2', text: 'JSON' }),
        edge('api', 'svc', { fromPort: 'e2', text: 'handler' }),
        edge('svc', 'db', { text: 'SQL' }),
      ]
    },
  },
  {
    id: 'login-wireframe',
    label: 'Login screen wireframe',
    description: 'Clean browser wireframe for sign-in with email, password, and SSO.',
    create: () => [
      ui('w_browser', 'browser', 0, 0, 620, 430, '', { url: 'https://app.example.com/login' }),
      ui('w_card', 'card', 170, 68, 280, 316, 'Sign in', { blank: 'true' }),
      ui('w_email', 'input', 196, 122, 228, 46, 'Work email', { placeholder: 'name@company.com' }),
      ui('w_pass', 'input', 196, 180, 228, 46, 'Password', { placeholder: '••••••••' }),
      ui('w_rem', 'checkbox', 196, 238, 160, 22, 'Keep me signed in', { checked: 'true' }),
      ui('w_submit', 'button', 196, 274, 228, 36, 'Sign in', { variant: 'primary' }),
      ui('w_sso', 'button', 196, 320, 228, 34, 'Continue with SSO', { variant: 'secondary' }),
    ],
  },
  {
    id: 'basic-rag',
    label: 'Basic RAG',
    description: 'Ingestion pipeline into a vector store paired with query retrieval and LLM generation.',
    create: () => [
      // Row 0: Ingestion pipeline
      nc('src', 100, 76, 'document-source', 'Document Source', 'PDFs & Markdown', 'lucide:files', { formats: 'pdf,md' }),
      nc('chunk', 390, 76, 'chunker', 'Chunker', '512 tok / 64 overlap', 'lucide:scissors', { chunk_size: '512', overlap: '64' }),
      nc('emb_in', 680, 76, 'embedder', 'Embedder', 'text-embedding-3', 'lucide:sparkles', { model: 'text-embedding-3-small' }),
      // Shared store between ingestion and query rows
      nc('vs', 980, 148, 'vector-store', 'Vector Store', 'Qdrant HNSW', 'si:qdrant', { metric: 'cosine', dimensions: '1536' }),
      // Row 1: Query flow
      nc('q', 100, 280, 'user', 'User Query', 'Natural language', 'lucide:user'),
      nc('emb_q', 390, 280, 'embedding-model', 'Query Embedder', 'Same encoder', 'lucide:sparkles', { model: 'text-embedding-3-small' }),
      nc('llm', 980, 280, 'llm', 'LLM', 'Grounded answer', 'lucide:brain', { model: 'claude-sonnet-4', temperature: '0.1' }),
      edge('src', 'chunk'),
      edge('chunk', 'emb_in'),
      edge('emb_in', 'vs', { toAnchor: [0, 0.3], text: 'upsert' }),
      edge('q', 'emb_q'),
      edge('emb_q', 'vs', { fromAnchor: [1, 0.3], toAnchor: [0, 0.7], text: 'top_k=5' }),
      edge('vs', 'llm', { fromAnchor: [0.5, 1], toAnchor: [0.5, 0], text: 'context' }),
      edge('q', 'llm', { fromAnchor: [0.5, 1], toAnchor: [0.5, 1], text: 'prompt', dash: 'dashed' }),
    ],
  },
  {
    id: 'advanced-rag',
    label: 'Advanced RAG',
    description: 'Hybrid BM25+dense retrieval, cross-encoder reranking, context packing, and citations.',
    create: () => [
      // Ingestion left -> dual indexes -> hybrid retriever -> rerank -> context -> LLM -> citations
      nc('src', 100, 160, 'document-source', 'Document Source', 'Docs, wiki, tickets', 'lucide:files'),
      nc('loader', 390, 160, 'loader', 'Loader & OCR', 'Extract structure', 'lucide:file-input'),
      nc('chunk', 680, 160, 'chunker', 'Semantic Chunker', 'Parent/child chunks', 'lucide:scissors', { chunk_size: '384', overlap: '48' }),
      nc('vs', 980, 76, 'vector-store', 'Vector Store', 'Dense index', 'si:qdrant', { index: 'hnsw' }),
      nc('bm25', 980, 244, 'elasticsearch', 'BM25 Index', 'Lexical search', 'si:elasticsearch'),
      nc('hybrid', 1290, 160, 'hybrid-retriever', 'Hybrid Retriever', 'RRF fusion', 'lucide:text-search', { top_k: '24', alpha: '0.6' }),
      nc('rerank', 1600, 160, 'reranker', 'Reranker', 'Cross-encoder', 'lucide:sliders-horizontal', { top_k: '6' }),
      nc('ctx', 1900, 160, 'context-builder', 'Context Builder', 'Pack & dedupe', 'lucide:layers', { max_tokens: '6000' }),
      nc('llm', 2190, 160, 'llm', 'Answer LLM', 'Strict grounding', 'lucide:brain', { model: 'claude-sonnet-4', temperature: '0.1' }),
      nc('cite', 2480, 160, 'citations', 'Citations', 'Inline source links', 'lucide:quote', { verify: 'strict' }),
      // Query entry sits cleanly below the indexes and feeds up into Hybrid Retriever
      nc('q', 680, 380, 'user', 'User Query', 'Search / chat', 'lucide:user'),
      nc('rewrite', 980, 380, 'llm', 'Query Rewriter', 'Expand & HyDE', 'lucide:brain', { model: 'fast-model', temperature: '0.0' }),
      edge('src', 'loader'),
      edge('loader', 'chunk'),
      edge('chunk', 'vs', { fromAnchor: [1, 0.3], text: 'vectors' }),
      edge('chunk', 'bm25', { fromAnchor: [1, 0.7], text: 'tokens' }),
      edge('vs', 'hybrid', { toAnchor: [0, 0.3], text: 'dense' }),
      edge('bm25', 'hybrid', { toAnchor: [0, 0.7], text: 'sparse' }),
      edge('q', 'rewrite'),
      edge('rewrite', 'hybrid', { toAnchor: [0.5, 1], text: 'query' }),
      edge('hybrid', 'rerank', { text: 'top 24' }),
      edge('rerank', 'ctx', { text: 'top 6' }),
      edge('ctx', 'llm'),
      edge('llm', 'cite'),
    ],
  },
  {
    id: 'multi-agent-orchestrator',
    label: 'Multi-agent orchestrator',
    description: 'Supervisor coordinating specialist sub-agents, MCP tools, memory, and human approval.',
    create: () => [
      nc('user', 100, 220, 'user', 'User Task', 'Goal / request', 'lucide:user'),
      nc('plan', 390, 76, 'planner', 'Planner', 'Decomposes task', 'lucide:list-checks', { strategy: 'dag' }),
      nc('orch', 390, 220, 'orchestrator', 'Orchestrator', 'Routes & synthesizes', 'lucide:workflow', { mode: 'supervisor', max_parallel: '3' }),
      nc('mem', 390, 364, 'long-term-memory', 'Shared Memory', 'Decisions & facts', 'lucide:library', { scope: 'task' }),
      nc('sub_res', 700, 76, 'sub-agent', 'Research Agent', 'Search & cite', 'lucide:bot-message-square', { max_turns: '8' }),
      nc('sub_code', 700, 220, 'sub-agent', 'Coding Agent', 'Edit & test', 'lucide:bot-message-square', { max_turns: '16' }),
      nc('sub_rev', 700, 364, 'sub-agent', 'Reviewer Agent', 'Verify quality', 'lucide:bot-message-square', { max_turns: '6' }),
      nc('mcp', 1020, 148, 'mcp-server', 'MCP Server', 'Docs, repo, DB tools', 'si:modelcontextprotocol', { transport: 'streamable-http' }),
      nc('hitl', 1020, 292, 'human-approval', 'Human Approval', 'High-risk actions', 'lucide:user-check', { channel: 'slack' }),
      edge('user', 'orch'),
      edge('orch', 'plan', { fromAnchor: [0.5, 0], toAnchor: [0.5, 1] }),
      edge('orch', 'mem', { fromAnchor: [0.5, 1], toAnchor: [0.5, 0], startHead: 'arrow', endHead: 'arrow' }),
      edge('orch', 'sub_res', { fromAnchor: [1, 0.25], text: 'handoff' }),
      edge('orch', 'sub_code', { fromAnchor: [1, 0.5], text: 'handoff' }),
      edge('orch', 'sub_rev', { fromAnchor: [1, 0.75], text: 'handoff' }),
      edge('sub_res', 'mcp', { toAnchor: [0, 0.3] }),
      edge('sub_code', 'mcp', { fromAnchor: [1, 0.3], toAnchor: [0, 0.7] }),
      edge('sub_code', 'hitl', { fromAnchor: [1, 0.7], text: 'write/deploy', dash: 'dashed' }),
    ],
  },
  {
    id: 'agent-harness',
    label: 'Agent harness',
    description: 'Production agent runtime with prompt, context compaction, gates, sandbox, evals, and traces.',
    create: () => [
      // Runtime frame spans the core execution components; trigger and evaluator sit outside.
      { id: 'f_rt', type: 'frame', x: 255, y: 20, w: 1480, h: 420, name: 'Harness Runtime' },
      // Main execution flow straight left -> right on cy = 230
      nc('input', 100, 230, 'user', 'User / Trigger', 'API or event', 'lucide:user'),
      nc('guard_in', 390, 230, 'guardrail', 'Input Guardrail', 'Injection & PII', 'lucide:shield-alert', { mode: 'block' }),
      nc('loop', 690, 230, 'agent-loop', 'Agent Loop', 'Plan → act → observe', 'lucide:repeat', { max_turns: '25' }),
      nc('gate', 1000, 230, 'permission-gate', 'Permission Gate', 'Allow / ask / deny', 'lucide:shield-ban', { default_policy: 'ask' }),
      nc('registry', 1300, 230, 'tool-registry', 'Tool Registry', 'Schemas & hooks', 'lucide:blocks'),
      nc('sandbox', 1600, 230, 'sandbox', 'Sandbox', 'Isolated exec', 'lucide:box', { isolation: 'microvm' }),
      nc('eval', 1900, 230, 'evaluator', 'Evaluator', 'Rubric & checks', 'lucide:clipboard-check', { threshold: '0.85' }),
      // Top supporting row (cy = 80)
      nc('prompt', 390, 80, 'system-prompt', 'System Prompt', 'Rules & policy', 'lucide:message-square-text', { version: 'v2' }),
      nc('budget', 690, 80, 'token-budget', 'Token Budget', 'Cost & retry caps', 'lucide:coins', { max_usd: '2.00' }),
      nc('state', 1000, 80, 'state-store', 'State Store', 'Checkpoints', 'lucide:database'),
      // Bottom supporting row (cy = 380)
      nc('compact', 100, 380, 'compaction', 'Compaction', 'Summarize @ 80%', 'lucide:combine', { trigger_pct: '80' }),
      nc('ctx', 390, 380, 'context-window', 'Context Window', '200k token budget', 'lucide:panel-left', { max_tokens: '200000' }),
      nc('trace', 1000, 380, 'trace-telemetry', 'Trace / Telemetry', 'OTel spans & cost', 'lucide:activity'),
      // Main straight pipeline
      edge('input', 'guard_in'),
      edge('guard_in', 'loop'),
      edge('loop', 'gate', { text: 'check' }),
      edge('gate', 'registry'),
      edge('registry', 'sandbox'),
      edge('sandbox', 'eval', { dash: 'dashed', text: 'output' }),
      // Top attachments (each in its own open gutter, clear of budget)
      edge('prompt', 'loop', { fromAnchor: [1, 0.5], toAnchor: [0, 0.2] }),
      edge('budget', 'loop', { fromAnchor: [0.5, 1], toAnchor: [0.5, 0] }),
      edge('loop', 'state', { fromAnchor: [1, 0.2], toAnchor: [0, 0.5], text: 'checkpoint' }),
      // Bottom attachments (each in its own open gutter)
      edge('compact', 'ctx', { dash: 'dashed', text: 'trim' }),
      edge('ctx', 'loop', { fromAnchor: [1, 0.5], toAnchor: [0, 0.8] }),
      edge('loop', 'trace', { fromAnchor: [1, 0.8], toAnchor: [0, 0.5], dash: 'dashed', text: 'spans' }),
    ],
  },
]
