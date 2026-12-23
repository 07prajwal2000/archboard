/** Plain-data component catalog covering infra, schema, API, wireframes, AI models, RAG, agents, and harness. */
import type { ElementInput } from '../core/commands'
import type { CatalogItem } from '../core/contracts'
import type { Column, Endpoint, Style } from '../core/types'
import { uid } from './measure'
import { apiMinSize } from './api'
import { nodeAlign, nodeMinSize } from './node'
import { tableMinSize } from './table'
import { uiMinSize, type UiKind } from './ui'

interface NodeSpec {
  id: string
  label: string
  category: string
  kind: string
  icon: string
  subtitle?: string
  keywords: string[]
  props?: Record<string, string>
}

const NODE_SPECS: NodeSpec[] = [
  // Compute
  { id: 'compute.service', label: 'Service', category: 'Compute', kind: 'service', icon: 'lucide:server', subtitle: 'HTTP / gRPC', keywords: ['server', 'backend', 'app'] },
  { id: 'compute.microservice', label: 'Microservice', category: 'Compute', kind: 'microservice', icon: 'lucide:boxes', subtitle: 'Domain service', keywords: ['svc', 'api', 'distributed'] },
  { id: 'compute.worker', label: 'Worker', category: 'Compute', kind: 'worker', icon: 'lucide:cog', subtitle: 'Async job runner', keywords: ['background', 'consumer', 'job'] },
  { id: 'compute.serverless', label: 'Serverless Function', category: 'Compute', kind: 'serverless', icon: 'lucide:zap', subtitle: 'FaaS', keywords: ['lambda', 'cloud function', 'edge'], props: { runtime: 'nodejs22', timeout: '30s' } },
  { id: 'compute.container', label: 'Container', category: 'Compute', kind: 'container', icon: 'si:docker', subtitle: 'Docker', keywords: ['docker', 'oci', 'image'] },
  { id: 'compute.kubernetes', label: 'Kubernetes', category: 'Compute', kind: 'container', icon: 'si:kubernetes', subtitle: 'Cluster', keywords: ['k8s', 'pod', 'deployment', 'orchestration'] },
  { id: 'compute.vm', label: 'Virtual Machine', category: 'Compute', kind: 'vm', icon: 'lucide:cpu', subtitle: 'Compute host', keywords: ['ec2', 'instance', 'host'] },
  { id: 'compute.cron', label: 'Scheduler / Cron', category: 'Compute', kind: 'cron', icon: 'lucide:clock', subtitle: 'Periodic job', keywords: ['schedule', 'timer', 'batch'], props: { schedule: '0 * * * *' } },

  // Networking
  { id: 'net.gateway', label: 'API Gateway', category: 'Networking', kind: 'api-gateway', icon: 'lucide:route', subtitle: 'Routing & auth', keywords: ['kong', 'envoy', 'edge'] },
  { id: 'net.lb', label: 'Load Balancer', category: 'Networking', kind: 'load-balancer', icon: 'lucide:scale', subtitle: 'L4 / L7', keywords: ['alb', 'nlb', 'nginx', 'traffic'] },
  { id: 'net.cdn', label: 'CDN', category: 'Networking', kind: 'cdn', icon: 'si:cloudflare', subtitle: 'Edge cache', keywords: ['cloudfront', 'fastly', 'cloudflare'] },
  { id: 'net.dns', label: 'DNS', category: 'Networking', kind: 'dns', icon: 'lucide:compass', subtitle: 'Route 53 / DNS', keywords: ['domain', 'resolver'] },
  { id: 'net.proxy', label: 'Reverse Proxy', category: 'Networking', kind: 'reverse-proxy', icon: 'si:nginx', subtitle: 'TLS termination', keywords: ['nginx', 'caddy', 'traefik'] },
  { id: 'net.vpc', label: 'VPC / Network', category: 'Networking', kind: 'vpc', icon: 'lucide:network', subtitle: 'Isolated network', keywords: ['subnet', 'vlan', 'cidr'] },
  { id: 'net.ingress', label: 'Ingress Controller', category: 'Networking', kind: 'ingress', icon: 'lucide:arrow-left-right', subtitle: 'Cluster ingress', keywords: ['k8s', 'route', 'http'] },
  { id: 'net.mesh', label: 'Service Mesh', category: 'Networking', kind: 'mesh', icon: 'si:istio', subtitle: 'mTLS & retries', keywords: ['istio', 'linkerd', 'envoy'] },
  { id: 'net.nat', label: 'NAT Gateway (IPv4)', category: 'Networking', kind: 'nat-gateway', icon: 'lucide:arrow-up-from-line', subtitle: 'Outbound only', keywords: ['nat', 'snat', 'egress', 'cloud nat', 'ipv4'], props: { ip: 'IPv4' } },
  { id: 'net.nat6', label: 'NAT Gateway (IPv6)', category: 'Networking', kind: 'nat64-gateway', icon: 'lucide:arrow-right-from-line', subtitle: 'NAT64 / DNS64', keywords: ['nat64', 'dns64', 'egress', 'ipv6'], props: { ip: 'IPv6' } },
  { id: 'net.igw', label: 'Internet Gateway', category: 'Networking', kind: 'internet-gateway', icon: 'lucide:door-open', subtitle: 'IPv4 / IPv6', keywords: ['igw', 'public', 'ipv6'] },
  { id: 'net.eigw', label: 'Egress-only Gateway', category: 'Networking', kind: 'egress-only-gateway', icon: 'lucide:log-out', subtitle: 'IPv6 outbound only', keywords: ['eigw', 'ipv6'], props: { ip: 'IPv6' } },
  { id: 'net.routes', label: 'Route Table', category: 'Networking', kind: 'route-table', icon: 'lucide:milestone', subtitle: 'Subnet routes', keywords: ['routing', 'cidr', 'subnet'], props: { '0.0.0.0/0': 'NAT gateway', '::/0': 'egress-only gateway' } },
  { id: 'net.nacl', label: 'Network ACL', category: 'Networking', kind: 'network-acl', icon: 'lucide:list-filter', subtitle: 'Subnet rules', keywords: ['nacl', 'stateless', 'firewall', 'subnet'] },
  { id: 'net.sg', label: 'Security Group', category: 'Networking', kind: 'security-group', icon: 'lucide:brick-wall-shield', subtitle: 'Instance firewall', keywords: ['nsg', 'stateful', 'firewall'] },
  { id: 'net.public-ip', label: 'Public IP', category: 'Networking', kind: 'public-ip', icon: 'lucide:map-pin', subtitle: 'Static address', keywords: ['elastic ip', 'eip', 'ipv4', 'ipv6'] },
  { id: 'net.vpn', label: 'VPN Gateway', category: 'Networking', kind: 'vpn-gateway', icon: 'lucide:globe-lock', subtitle: 'Site-to-site IPsec', keywords: ['tunnel', 'wireguard'] },
  { id: 'net.peering', label: 'Network Peering', category: 'Networking', kind: 'network-peering', icon: 'lucide:cable', subtitle: 'Private routing', keywords: ['vpc peering', 'transit'] },
  { id: 'net.private-endpoint', label: 'Private Endpoint', category: 'Networking', kind: 'private-endpoint', icon: 'lucide:ethernet-port', subtitle: 'Private service access', keywords: ['privatelink', 'private service connect'] },

  // Data
  { id: 'data.postgres', label: 'PostgreSQL', category: 'Data', kind: 'postgres', icon: 'si:postgresql', subtitle: 'Relational DB', keywords: ['sql', 'rds', 'pg', 'oltp'], props: { engine: 'postgres 17' } },
  { id: 'data.mysql', label: 'MySQL', category: 'Data', kind: 'mysql', icon: 'si:mysql', subtitle: 'Relational DB', keywords: ['sql', 'innodb', 'oltp'] },
  { id: 'data.sqlite', label: 'SQLite', category: 'Data', kind: 'sqlite', icon: 'si:sqlite', subtitle: 'Embedded SQL', keywords: ['libsql', 'turso', 'local'] },
  { id: 'data.mongodb', label: 'MongoDB', category: 'Data', kind: 'mongodb', icon: 'si:mongodb', subtitle: 'Document DB', keywords: ['nosql', 'json', 'atlas'] },
  { id: 'data.redis', label: 'Redis', category: 'Data', kind: 'redis', icon: 'si:redis', subtitle: 'In-memory cache', keywords: ['cache', 'kv', 'valkey', 'ttl'], props: { eviction: 'allkeys-lru' } },
  { id: 'data.clickhouse', label: 'ClickHouse', category: 'Data', kind: 'clickhouse', icon: 'si:clickhouse', subtitle: 'OLAP analytics', keywords: ['columnar', 'analytics', 'events'] },
  { id: 'data.elasticsearch', label: 'Elasticsearch', category: 'Data', kind: 'elasticsearch', icon: 'si:elasticsearch', subtitle: 'Full-text search', keywords: ['search', 'bm25', 'index', 'opensearch'] },
  { id: 'data.warehouse', label: 'Data Warehouse', category: 'Data', kind: 'data-warehouse', icon: 'si:snowflake', subtitle: 'OLAP store', keywords: ['snowflake', 'bigquery', 'analytics'] },
  { id: 'data.neo4j', label: 'Graph Database', category: 'Data', kind: 'neo4j', icon: 'si:neo4j', subtitle: 'Property graph', keywords: ['neo4j', 'cypher', 'knowledge graph'] },
  { id: 'data.generic', label: 'Database', category: 'Data', kind: 'database', icon: 'lucide:database', subtitle: 'Primary store', keywords: ['db', 'datastore', 'persistence'] },

  // Messaging
  { id: 'msg.queue', label: 'Message Queue', category: 'Messaging', kind: 'queue', icon: 'lucide:list-ordered', subtitle: 'FIFO / Standard', keywords: ['sqs', 'job', 'async', 'broker'] },
  { id: 'msg.kafka', label: 'Kafka', category: 'Messaging', kind: 'kafka', icon: 'si:apachekafka', subtitle: 'Event streaming', keywords: ['topic', 'partition', 'log', 'stream'] },
  { id: 'msg.rabbitmq', label: 'RabbitMQ', category: 'Messaging', kind: 'rabbitmq', icon: 'si:rabbitmq', subtitle: 'AMQP broker', keywords: ['exchange', 'routing', 'queue'] },
  { id: 'msg.nats', label: 'NATS', category: 'Messaging', kind: 'nats', icon: 'si:natsdotio', subtitle: 'Pub/sub & JetStream', keywords: ['messaging', 'rpc', 'stream'] },
  { id: 'msg.pubsub', label: 'Pub/Sub Topic', category: 'Messaging', kind: 'pubsub', icon: 'lucide:megaphone', subtitle: 'Fan-out', keywords: ['sns', 'events', 'broadcast'] },
  { id: 'msg.dlq', label: 'Dead Letter Queue', category: 'Messaging', kind: 'dead-letter-queue', icon: 'lucide:inbox', subtitle: 'Failed messages', keywords: ['dlq', 'retry', 'poison'] },
  { id: 'msg.bus', label: 'Event Bus', category: 'Messaging', kind: 'event-bus', icon: 'lucide:share-2', subtitle: 'Domain events', keywords: ['eventbridge', 'cqrs', 'dispatch'] },

  // Storage
  { id: 'storage.object', label: 'Object Storage', category: 'Storage', kind: 'object-storage', icon: 'lucide:hard-drive', subtitle: 'S3-compatible', keywords: ['s3', 'r2', 'gcs', 'bucket', 'blob'] },
  { id: 'storage.minio', label: 'MinIO', category: 'Storage', kind: 'minio', icon: 'si:minio', subtitle: 'Self-hosted S3', keywords: ['object', 'bucket', 's3'] },
  { id: 'storage.files', label: 'File Storage', category: 'Storage', kind: 'file-storage', icon: 'lucide:folder', subtitle: 'NFS / EFS', keywords: ['filesystem', 'volume', 'disk'] },
  { id: 'storage.lake', label: 'Data Lake', category: 'Storage', kind: 'data-lake', icon: 'si:databricks', subtitle: 'Parquet / Iceberg', keywords: ['raw', 'bronze', 'silver', 'gold'] },
  { id: 'storage.archive', label: 'Cold Archive', category: 'Storage', kind: 'archive', icon: 'lucide:archive', subtitle: 'Glacier / retention', keywords: ['backup', 'compliance'] },

  // Security
  { id: 'sec.auth', label: 'Auth Service', category: 'Security', kind: 'auth', icon: 'lucide:shield-check', subtitle: 'OAuth / OIDC', keywords: ['jwt', 'sso', 'login', 'session'] },
  { id: 'sec.waf', label: 'WAF / Firewall', category: 'Security', kind: 'waf', icon: 'lucide:shield-alert', subtitle: 'Edge protection', keywords: ['ddos', 'owasp', 'rules'] },
  { id: 'sec.iam', label: 'IAM / RBAC', category: 'Security', kind: 'iam', icon: 'lucide:shield-user', subtitle: 'Access policies', keywords: ['permissions', 'roles', 'acl'] },
  { id: 'sec.vault', label: 'Secrets Vault', category: 'Security', kind: 'vault', icon: 'si:vault', subtitle: 'Keys & tokens', keywords: ['kms', 'secrets', 'hashicorp'] },
  { id: 'sec.limiter', label: 'Rate Limiter', category: 'Security', kind: 'rate-limiter', icon: 'lucide:gauge', subtitle: 'Token bucket', keywords: ['throttle', 'quota', '429'], props: { limit: '100/min' } },
  { id: 'sec.keycloak', label: 'Keycloak', category: 'Security', kind: 'keycloak', icon: 'si:keycloak', subtitle: 'Identity provider', keywords: ['idp', 'saml', 'oidc'] },

  // Observability
  { id: 'obs.metrics', label: 'Metrics', category: 'Observability', kind: 'metrics', icon: 'si:prometheus', subtitle: 'Prometheus', keywords: ['timeseries', 'scrape', 'slo'] },
  { id: 'obs.dashboard', label: 'Dashboards', category: 'Observability', kind: 'grafana', icon: 'si:grafana', subtitle: 'Grafana', keywords: ['charts', 'panels', 'alerts'] },
  { id: 'obs.logs', label: 'Log Pipeline', category: 'Observability', kind: 'logs', icon: 'lucide:scroll-text', subtitle: 'Structured logs', keywords: ['loki', 'fluentd', 'audit'] },
  { id: 'obs.tracing', label: 'Distributed Tracing', category: 'Observability', kind: 'tracing', icon: 'si:opentelemetry', subtitle: 'OpenTelemetry', keywords: ['otel', 'jaeger', 'spans', 'trace'] },
  { id: 'obs.errors', label: 'Error Tracking', category: 'Observability', kind: 'sentry', icon: 'si:sentry', subtitle: 'Sentry', keywords: ['exceptions', 'crashes', 'stack'] },
  { id: 'obs.alerts', label: 'Alerting', category: 'Observability', kind: 'alerting', icon: 'lucide:bell', subtitle: 'PagerDuty / Ops', keywords: ['oncall', 'incident', 'webhook'] },

  // Clients
  { id: 'client.browser', label: 'Web App', category: 'Clients', kind: 'browser', icon: 'lucide:monitor', subtitle: 'Browser client', keywords: ['spa', 'ssr', 'frontend', 'web'] },
  { id: 'client.mobile', label: 'Mobile App', category: 'Clients', kind: 'mobile', icon: 'lucide:smartphone', subtitle: 'iOS / Android', keywords: ['native', 'app', 'react native'] },
  { id: 'client.desktop', label: 'Desktop App', category: 'Clients', kind: 'desktop', icon: 'lucide:laptop', subtitle: 'Electron / native', keywords: ['mac', 'windows', 'cli'] },
  { id: 'client.user', label: 'User', category: 'Clients', kind: 'user', icon: 'lucide:user', subtitle: 'End user', keywords: ['actor', 'person', 'customer'] },
  { id: 'client.users', label: 'Users', category: 'Clients', kind: 'users', icon: 'lucide:users', subtitle: 'Traffic source', keywords: ['audience', 'actors', 'clients'] },

  // External
  { id: 'ext.stripe', label: 'Stripe', category: 'External', kind: 'stripe', icon: 'si:stripe', subtitle: 'Payments API', keywords: ['billing', 'checkout', 'webhooks'] },
  { id: 'ext.email', label: 'Email Provider', category: 'External', kind: 'resend', icon: 'si:resend', subtitle: 'Transactional mail', keywords: ['smtp', 'sendgrid', 'resend'] },
  { id: 'ext.github', label: 'GitHub', category: 'External', kind: 'github', icon: 'si:github', subtitle: 'Repos & Actions', keywords: ['git', 'ci', 'webhooks'] },
  { id: 'ext.auth0', label: 'Auth0', category: 'External', kind: 'auth0', icon: 'si:auth0', subtitle: 'Managed IdP', keywords: ['sso', 'oauth', 'login'] },
  { id: 'ext.saas', label: 'External System', category: 'External', kind: 'external', icon: 'lucide:external-link', subtitle: 'Third-party API', keywords: ['partner', 'vendor', 'saas'] },
  { id: 'ext.webhook', label: 'Webhook Target', category: 'External', kind: 'webhook-target', icon: 'lucide:webhook', subtitle: 'Outbound callback', keywords: ['http', 'callback', 'event'] },

  // AI models
  { id: 'ai.llm', label: 'LLM', category: 'AI models', kind: 'llm', icon: 'lucide:brain', subtitle: 'Language model', keywords: ['gpt', 'claude', 'gemini', 'inference', 'chat'], props: { model: 'claude-sonnet-4', temperature: '0.2', max_tokens: '4096' } },
  { id: 'ai.embedding', label: 'Embedding Model', category: 'AI models', kind: 'embedding-model', icon: 'lucide:sparkles', subtitle: 'Vector encoder', keywords: ['embed', 'dense', 'dimensions'], props: { model: 'text-embedding-3-small', dimensions: '1536' } },
  { id: 'ai.reranker', label: 'Reranker', category: 'AI models', kind: 'reranker', icon: 'lucide:sliders-horizontal', subtitle: 'Cross-encoder', keywords: ['rerank', 'scoring', 'cohere'], props: { model: 'rerank-v3.5', top_n: '6' } },
  { id: 'ai.vision', label: 'Vision Model', category: 'AI models', kind: 'vision', icon: 'lucide:eye', subtitle: 'Image understanding', keywords: ['vlm', 'ocr', 'multimodal'], props: { model: 'vision-pro', max_images: '4' } },
  { id: 'ai.speech', label: 'Speech Model', category: 'AI models', kind: 'speech', icon: 'lucide:mic', subtitle: 'STT / TTS', keywords: ['whisper', 'audio', 'voice', 'tts'], props: { mode: 'stt', model: 'whisper-large-v3' } },
  { id: 'ai.finetuned', label: 'Fine-tuned Model', category: 'AI models', kind: 'fine-tuned-model', icon: 'lucide:flask-conical', subtitle: 'Custom weights', keywords: ['lora', 'sft', 'dpo', 'adapter'], props: { base_model: 'llama-3.3-70b', adapter: 'lora-r16' } },
  { id: 'ai.router', label: 'Model Router / Gateway', category: 'AI models', kind: 'model-router', icon: 'si:openrouter', subtitle: 'Fallback & cost routing', keywords: ['gateway', 'litellm', 'openrouter', 'fallback'], props: { strategy: 'latency+cost', fallback: 'enabled' } },

  // RAG
  { id: 'rag.source', label: 'Document Source', category: 'RAG', kind: 'document-source', icon: 'lucide:files', subtitle: 'PDF, docs, web, DB', keywords: ['corpus', 'knowledge', 'files'], props: { formats: 'pdf,md,html', sync: 'hourly' } },
  { id: 'rag.loader', label: 'Document Loader', category: 'RAG', kind: 'loader', icon: 'lucide:file-input', subtitle: 'Parse & extract', keywords: ['ingest', 'ocr', 'parser', 'etl'], props: { parser: 'unstructured', ocr: 'auto' } },
  { id: 'rag.chunker', label: 'Chunker', category: 'RAG', kind: 'chunker', icon: 'lucide:scissors', subtitle: 'Split with overlap', keywords: ['splitter', 'tokens', 'overlap'], props: { chunk_size: '512', overlap: '64', strategy: 'recursive' } },
  { id: 'rag.embedder', label: 'Embedder', category: 'RAG', kind: 'embedder', icon: 'lucide:sparkles', subtitle: 'Batch embedding', keywords: ['encode', 'vectors', 'ingestion'], props: { model: 'text-embedding-3-small', batch_size: '128' } },
  { id: 'rag.vectorstore', label: 'Vector Store', category: 'RAG', kind: 'vector-store', icon: 'si:qdrant', subtitle: 'ANN index', keywords: ['pinecone', 'qdrant', 'pgvector', 'milvus', 'hnsw'], props: { index: 'hnsw', metric: 'cosine', dimensions: '1536' } },
  { id: 'rag.hybrid', label: 'Hybrid Retriever', category: 'RAG', kind: 'hybrid-retriever', icon: 'lucide:text-search', subtitle: 'BM25 + dense RRF', keywords: ['search', 'retrieval', 'rrf', 'sparse'], props: { top_k: '20', alpha: '0.6', fusion: 'rrf' } },
  { id: 'rag.reranker', label: 'RAG Reranker', category: 'RAG', kind: 'reranker', icon: 'lucide:sliders-horizontal', subtitle: 'Top-K precision', keywords: ['cross-encoder', 'rank', 'relevance'], props: { model: 'bge-reranker-v2', top_k: '6' } },
  { id: 'rag.context', label: 'Context Builder', category: 'RAG', kind: 'context-builder', icon: 'lucide:layers', subtitle: 'Pack & deduplicate', keywords: ['prompt', 'assemble', 'window', 'compress'], props: { max_tokens: '6000', dedupe: 'true' } },
  { id: 'rag.citations', label: 'Citations', category: 'RAG', kind: 'citations', icon: 'lucide:quote', subtitle: 'Source attribution', keywords: ['grounding', 'references', 'links'], props: { format: 'inline', verify: 'strict' } },

  // Agents
  { id: 'agent.core', label: 'Agent', category: 'Agents', kind: 'agent', icon: 'lucide:bot', subtitle: 'Autonomous actor', keywords: ['ai', 'assistant', 'llm'], props: { model: 'claude-sonnet-4', max_turns: '12', temperature: '0.2' } },
  { id: 'agent.orchestrator', label: 'Orchestrator', category: 'Agents', kind: 'orchestrator', icon: 'lucide:workflow', subtitle: 'Routes & coordinates', keywords: ['supervisor', 'multi-agent', 'coordinator'], props: { mode: 'supervisor', max_parallel: '4' } },
  { id: 'agent.subagent', label: 'Sub-Agent', category: 'Agents', kind: 'sub-agent', icon: 'lucide:bot-message-square', subtitle: 'Specialist delegate', keywords: ['delegate', 'worker', 'child'], props: { role: 'specialist', max_turns: '8' } },
  { id: 'agent.planner', label: 'Planner', category: 'Agents', kind: 'planner', icon: 'lucide:list-checks', subtitle: 'Task decomposition', keywords: ['plan', 'dag', 'steps', 'reasoning'], props: { strategy: 'plan-and-execute', max_steps: '10' } },
  { id: 'agent.tool', label: 'Tool', category: 'Agents', kind: 'tool', icon: 'lucide:wrench', subtitle: 'Function call', keywords: ['function', 'action', 'api'], props: { schema: 'json-schema', timeout: '15s' } },
  { id: 'agent.mcp', label: 'MCP Server', category: 'Agents', kind: 'mcp-server', icon: 'si:modelcontextprotocol', subtitle: 'Tools & resources', keywords: ['model context protocol', 'stdio', 'sse'], props: { transport: 'streamable-http' } },
  { id: 'agent.memory-short', label: 'Short-term Memory', category: 'Agents', kind: 'short-term-memory', icon: 'lucide:history', subtitle: 'Session state', keywords: ['thread', 'buffer', 'conversation'], props: { scope: 'session', max_messages: '40' } },
  { id: 'agent.memory-long', label: 'Long-term Memory', category: 'Agents', kind: 'long-term-memory', icon: 'lucide:library', subtitle: 'Persistent recall', keywords: ['episodic', 'semantic', 'store'], props: { scope: 'user', top_k: '5' } },
  { id: 'agent.handoff', label: 'Handoff', category: 'Agents', kind: 'handoff', icon: 'lucide:handshake', subtitle: 'Transfer control', keywords: ['route', 'escalate', 'delegate'] },
  { id: 'agent.hitl', label: 'Human Approval', category: 'Agents', kind: 'human-approval', icon: 'lucide:user-check', subtitle: 'HITL checkpoint', keywords: ['review', 'confirm', 'interrupt'], props: { timeout: '24h', channel: 'slack' } },

  // Harness
  { id: 'harness.loop', label: 'Agent Loop', category: 'Harness', kind: 'agent-loop', icon: 'lucide:repeat', subtitle: 'Plan → act → observe', keywords: ['react', 'runtime', 'turn'], props: { max_turns: '25', stop_on_error: 'false' } },
  { id: 'harness.prompt', label: 'System Prompt', category: 'Harness', kind: 'system-prompt', icon: 'lucide:message-square-text', subtitle: 'Instructions & rules', keywords: ['policy', 'persona', 'instructions'], props: { version: 'v1.0', cache: 'ephemeral' } },
  { id: 'harness.context', label: 'Context Window', category: 'Harness', kind: 'context-window', icon: 'lucide:panel-left', subtitle: 'Token budget manager', keywords: ['tokens', 'window', 'memory'], props: { max_tokens: '200000', reserve_output: '16000' } },
  { id: 'harness.compaction', label: 'Compaction', category: 'Harness', kind: 'compaction', icon: 'lucide:combine', subtitle: 'Summarize history', keywords: ['trim', 'prune', 'summarize'], props: { trigger_pct: '80', keep_recent: '8' } },
  { id: 'harness.registry', label: 'Tool Registry', category: 'Harness', kind: 'tool-registry', icon: 'lucide:blocks', subtitle: 'Discovery & schemas', keywords: ['catalog', 'manifest', 'mcp'], props: { lazy_load: 'true' } },
  { id: 'harness.sandbox', label: 'Sandbox', category: 'Harness', kind: 'sandbox', icon: 'lucide:box', subtitle: 'Isolated exec', keywords: ['container', 'microvm', 'firecracker', 'wasm'], props: { isolation: 'microvm', network: 'deny' } },
  { id: 'harness.permission', label: 'Permission Gate', category: 'Harness', kind: 'permission-gate', icon: 'lucide:shield-ban', subtitle: 'Allow / ask / deny', keywords: ['policy', 'approval', 'safety'], props: { default_policy: 'ask' } },
  { id: 'harness.hooks', label: 'Hooks', category: 'Harness', kind: 'hooks', icon: 'lucide:plug', subtitle: 'Pre / post lifecycle', keywords: ['intercept', 'middleware', 'callback'], props: { events: 'pre_tool,post_tool' } },
  { id: 'harness.skills', label: 'Skills', category: 'Harness', kind: 'skills', icon: 'lucide:puzzle', subtitle: 'Reusable workflows', keywords: ['playbooks', 'procedures', 'prompts'], props: { load_mode: 'on-demand' } },
  { id: 'harness.state', label: 'State Store', category: 'Harness', kind: 'state-store', icon: 'lucide:database', subtitle: 'Checkpoints & artifacts', keywords: ['checkpoint', 'resume', 'persistence'], props: { durability: 'fsync' } },
  { id: 'harness.evaluator', label: 'Evaluator', category: 'Harness', kind: 'evaluator', icon: 'lucide:clipboard-check', subtitle: 'Evals & LLM-judge', keywords: ['grade', 'benchmark', 'rubric', 'qa'], props: { judge: 'claude-sonnet-4', threshold: '0.85' } },
  { id: 'harness.guardrail', label: 'Guardrail', category: 'Harness', kind: 'guardrail', icon: 'lucide:shield-alert', subtitle: 'PII, injection, schema', keywords: ['safety', 'moderation', 'validation'], props: { mode: 'block', checks: 'pii,injection' } },
  { id: 'harness.trace', label: 'Trace / Telemetry', category: 'Harness', kind: 'trace-telemetry', icon: 'lucide:activity', subtitle: 'Spans, latency, cost', keywords: ['otel', 'observability', 'langfuse'], props: { export: 'otlp', sample_rate: '1.0' } },
  { id: 'harness.budget', label: 'Token Budget', category: 'Harness', kind: 'token-budget', icon: 'lucide:coins', subtitle: 'Cost & step caps', keywords: ['cost', 'quota', 'usd', 'limits'], props: { max_usd: '2.00', max_input_tokens: '150000' } },
  { id: 'harness.retry', label: 'Retry Policy', category: 'Harness', kind: 'retry-policy', icon: 'lucide:rotate-ccw', subtitle: 'Backoff & circuit break', keywords: ['resilience', 'timeout', 'fallback'], props: { max_retries: '3', backoff: 'exponential' } },
]

function buildNodeItem(spec: NodeSpec): CatalogItem {
  return {
    id: spec.id,
    label: spec.label,
    category: spec.category,
    keywords: [...spec.keywords, spec.kind],
    icon: spec.icon,
    create: (): ElementInput[] => {
      const base = {
        type: 'node' as const,
        kind: spec.kind,
        text: spec.label,
        subtitle: spec.subtitle ?? '',
        icon: spec.icon,
        props: { ...(spec.props ?? {}) },
      }
      const size = nodeMinSize({
        id: 'tmp', x: 0, y: 0, w: 168, h: 56, angle: 0, groupIds: [], locked: false, frameId: null,
        style: { stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1, radius: 6, fontSize: 14, font: 'sans', align: 'left' },
        ...base,
      })
      return [{ ...base, w: size.w, h: size.h, style: { align: nodeAlign() } }]
    },
  }
}

const makeCol = (name: string, dataType: string, flags?: Partial<Pick<Column, 'pk' | 'fk' | 'unique' | 'nullable'>>): Column => ({
  id: uid(),
  name,
  dataType,
  pk: flags?.pk ?? false,
  fk: flags?.fk ?? false,
  unique: flags?.unique ?? false,
  nullable: flags?.nullable ?? false,
})

const schemaItems: CatalogItem[] = [
  {
    id: 'schema.table',
    label: 'DB Table',
    category: 'Database schema',
    keywords: ['entity', 'sql', 'table', 'model', 'erd'],
    icon: 'lucide:table-properties',
    create: () => {
      const columns = [
        makeCol('id', 'uuid', { pk: true }),
        makeCol('name', 'text'),
        makeCol('created_at', 'timestamptz'),
      ]
      const min = tableMinSize({
        id: 'tmp', type: 'table', name: 'users', columns, x: 0, y: 0, w: 240, h: 0,
        angle: 0, groupIds: [], locked: false, frameId: null,
        style: { stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1, radius: 6, fontSize: 13, font: 'sans', align: 'left' },
      })
      return [{ type: 'table', name: 'users', columns, w: min.w, h: min.h }]
    },
  },
  {
    id: 'schema.join-table',
    label: 'Join Table',
    category: 'Database schema',
    keywords: ['many-to-many', 'pivot', 'bridge', 'fk'],
    icon: 'lucide:link-2',
    create: () => {
      const columns = [
        makeCol('left_id', 'uuid', { pk: true, fk: true }),
        makeCol('right_id', 'uuid', { pk: true, fk: true }),
        makeCol('created_at', 'timestamptz'),
      ]
      const min = tableMinSize({
        id: 'tmp', type: 'table', name: 'join_table', columns, x: 0, y: 0, w: 240, h: 0,
        angle: 0, groupIds: [], locked: false, frameId: null,
        style: { stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1, radius: 6, fontSize: 13, font: 'sans', align: 'left' },
      })
      return [{ type: 'table', name: 'join_table', columns, w: min.w, h: min.h }]
    },
  },
]

const makeEp = (method: Endpoint['method'], path: string, summary: string, request = '', response = ''): Endpoint => ({
  id: uid(), method, path, summary, request, response,
})

const apiItems: CatalogItem[] = [
  {
    id: 'api.rest',
    label: 'REST API',
    category: 'API',
    keywords: ['http', 'endpoints', 'openapi', 'routes'],
    icon: 'lucide:braces',
    create: () => {
      const endpoints = [
        makeEp('GET', '/items', 'List items', '', '{ "items": [] }'),
        makeEp('POST', '/items', 'Create item', '{ "name": "string" }', '{ "id": "uuid" }'),
        makeEp('GET', '/items/:id', 'Get item'),
        makeEp('PATCH', '/items/:id', 'Update item'),
        makeEp('DELETE', '/items/:id', 'Delete item'),
      ]
      const min = apiMinSize({
        id: 'tmp', type: 'api', name: 'Items API', baseUrl: '/api/v1', endpoints, x: 0, y: 0, w: 320, h: 0,
        angle: 0, groupIds: [], locked: false, frameId: null,
        style: { stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1, radius: 6, fontSize: 13, font: 'sans', align: 'left' },
      })
      return [{ type: 'api', name: 'Items API', baseUrl: '/api/v1', endpoints, w: min.w, h: min.h }]
    },
  },
  {
    id: 'api.websocket',
    label: 'WebSocket API',
    category: 'API',
    keywords: ['ws', 'realtime', 'stream', 'events'],
    icon: 'si:socketdotio',
    create: () => {
      const endpoints = [
        makeEp('WS', '/stream', 'Bidirectional events'),
        makeEp('POST', '/sessions', 'Mint socket token'),
      ]
      const min = apiMinSize({
        id: 'tmp', type: 'api', name: 'Realtime API', baseUrl: 'wss://api.example.com', endpoints, x: 0, y: 0, w: 320, h: 0,
        angle: 0, groupIds: [], locked: false, frameId: null,
        style: { stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1, radius: 6, fontSize: 13, font: 'sans', align: 'left' },
      })
      return [{ type: 'api', name: 'Realtime API', baseUrl: 'wss://api.example.com', endpoints, w: min.w, h: min.h }]
    },
  },
  {
    id: 'api.graphql',
    label: 'GraphQL Endpoint',
    category: 'API',
    keywords: ['graphql', 'query', 'mutation', 'schema'],
    icon: 'si:graphql',
    create: () => {
      const endpoints = [
        makeEp('POST', '/graphql', 'Query & mutations', '{ "query": "{ viewer { id } }" }', '{ "data": {} }'),
        makeEp('WS', '/graphql/subscriptions', 'Subscriptions'),
      ]
      const min = apiMinSize({
        id: 'tmp', type: 'api', name: 'GraphQL API', baseUrl: 'https://api.example.com', endpoints, x: 0, y: 0, w: 320, h: 0,
        angle: 0, groupIds: [], locked: false, frameId: null,
        style: { stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1, radius: 6, fontSize: 13, font: 'sans', align: 'left' },
      })
      return [{ type: 'api', name: 'GraphQL API', baseUrl: 'https://api.example.com', endpoints, w: min.w, h: min.h }]
    },
  },
]

const UI_SPECS: { kind: UiKind; label: string; icon: string; text?: string; props?: Record<string, string>; keywords: string[] }[] = [
  { kind: 'browser', label: 'Browser Window', icon: 'lucide:app-window', text: '', props: { url: 'https://app.example.com' }, keywords: ['chrome', 'page', 'frame'] },
  { kind: 'phone', label: 'Phone Frame', icon: 'lucide:smartphone', text: '', keywords: ['mobile', 'ios', 'android'] },
  { kind: 'navbar', label: 'Navbar', icon: 'lucide:layout-grid', text: 'App', props: { items: 'Overview,Docs,Settings' }, keywords: ['header', 'top bar', 'nav'] },
  { kind: 'sidebar', label: 'Sidebar', icon: 'lucide:panel-left', text: 'Menu', props: { items: 'Dashboard,Projects,Users,Settings' }, keywords: ['drawer', 'nav', 'menu'] },
  { kind: 'tabs', label: 'Tabs', icon: 'lucide:columns-3', props: { items: 'General,Security,API' }, keywords: ['switch', 'segmented'] },
  { kind: 'button', label: 'Button', icon: 'lucide:mouse-pointer-click', text: 'Continue', props: { variant: 'primary' }, keywords: ['cta', 'submit', 'action'] },
  { kind: 'input', label: 'Input', icon: 'lucide:square-terminal', text: 'Email', props: { placeholder: 'you@example.com' }, keywords: ['field', 'text box', 'form'] },
  { kind: 'textarea', label: 'Textarea', icon: 'lucide:file-text', text: 'Notes', props: { placeholder: 'Write details…' }, keywords: ['multiline', 'comment', 'form'] },
  { kind: 'select', label: 'Select', icon: 'lucide:list', text: 'Role', props: { placeholder: 'Choose role' }, keywords: ['dropdown', 'picker', 'form'] },
  { kind: 'checkbox', label: 'Checkbox', icon: 'lucide:check-square', text: 'Remember me', props: { checked: 'true' }, keywords: ['check', 'boolean', 'form'] },
  { kind: 'radio', label: 'Radio', icon: 'lucide:circle-dot', text: 'Option A', props: { checked: 'true' }, keywords: ['choice', 'form'] },
  { kind: 'toggle', label: 'Toggle', icon: 'lucide:toggle-right', text: 'Enabled', props: { checked: 'true' }, keywords: ['switch', 'setting'] },
  { kind: 'table', label: 'Data Table', icon: 'lucide:table', props: { items: 'Name,Role,Status' }, keywords: ['grid', 'rows', 'list'] },
  { kind: 'card', label: 'Card', icon: 'lucide:layout-dashboard', text: 'Card title', keywords: ['panel', 'tile', 'box'] },
  { kind: 'modal', label: 'Modal Dialog', icon: 'lucide:app-window', text: 'Confirm action', keywords: ['dialog', 'popup', 'overlay'] },
  { kind: 'avatar', label: 'Avatar', icon: 'lucide:user', text: 'AB', keywords: ['profile', 'photo', 'initials'] },
  { kind: 'image', label: 'Image Placeholder', icon: 'lucide:image', keywords: ['media', 'photo', 'picture'] },
  { kind: 'chart', label: 'Chart Placeholder', icon: 'lucide:bar-chart-3', text: 'Requests / min', keywords: ['graph', 'analytics', 'bar'] },
  { kind: 'list', label: 'List', icon: 'lucide:rows-3', props: { items: 'First item,Second item,Third item' }, keywords: ['rows', 'items'] },
  { kind: 'breadcrumb', label: 'Breadcrumb', icon: 'lucide:signpost', props: { items: 'Home,Projects,Detail' }, keywords: ['path', 'trail', 'nav'] },
  { kind: 'pagination', label: 'Pagination', icon: 'lucide:list-ordered', keywords: ['pages', 'pager', 'nav'] },
  { kind: 'toast', label: 'Toast', icon: 'lucide:bell', text: 'Changes saved', keywords: ['notification', 'snackbar', 'alert'] },
]

const uiItems: CatalogItem[] = UI_SPECS.map((spec) => ({
  id: `ui.${spec.kind}`,
  label: spec.label,
  category: 'Frontend',
  keywords: ['wireframe', 'ui', spec.kind, ...spec.keywords],
  icon: spec.icon,
  create: () => {
    const min = uiMinSize({
      id: 'tmp', type: 'ui', kind: spec.kind, text: spec.text ?? '', props: spec.props ?? {},
      x: 0, y: 0, w: 0, h: 0, angle: 0, groupIds: [], locked: false, frameId: null,
      style: { stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1, radius: 6, fontSize: 13, font: 'sans', align: 'left' },
    })
    return [{ type: 'ui', kind: spec.kind, text: spec.text ?? '', props: { ...(spec.props ?? {}) }, w: min.w, h: min.h }]
  },
}))

/** Network boundaries are frames, so that what is dropped inside moves with them. */
const boundary = (id: string, label: string, icon: string, name: string, w: number, h: number, stroke: string, dash: Style['dash'], keywords: string[]): CatalogItem => ({
  id, label, category: 'Networking', icon,
  keywords: ['cidr', 'network', ...keywords],
  create: () => [{ type: 'frame', name, w, h, style: { stroke, dash } }],
})

const boundaryItems: CatalogItem[] = [
  boundary('net.vpc-boundary', 'VPC Boundary', 'lucide:cloud', 'VPC 10.0.0.0/16', 960, 560, 'auto', 'solid', ['vnet', 'subnet']),
  boundary('net.subnet-public', 'Public Subnet', 'lucide:globe', 'Public subnet 10.0.1.0/24', 420, 280, 'var(--color-subnet-public)', 'dashed', ['subnet']),
  boundary('net.subnet-private', 'Private Subnet', 'lucide:lock', 'Private subnet 10.0.2.0/24', 420, 280, 'var(--color-accent)', 'dashed', ['subnet']),
  boundary('net.subnet-dual', 'Subnet (IPv4/IPv6)', 'lucide:square-dashed', 'Subnet 10.0.3.0/24, 2001:db8:0:3::/64', 420, 280, 'auto', 'dotted', ['subnet', 'ipv6', 'dual stack']),
]

export const catalog: CatalogItem[] = [
  ...NODE_SPECS.map(buildNodeItem),
  ...boundaryItems,
  ...schemaItems,
  ...apiItems,
  ...uiItems,
  { id: 'note.sticky', label: 'Sticky note', category: 'Notes', icon: 'lucide:sticky-note', keywords: ['sticky', 'note', 'comment', 'question', 'decision'], create: () => [{ type: 'note' }] },
]

export const catalogCategories: string[] = Array.from(new Set(catalog.map((item) => item.category)))
