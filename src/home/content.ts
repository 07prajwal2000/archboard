/** Facts the page states about the editor. They are copied, since importing them would load it; content.test.ts compares them. */

export const REPO = 'https://github.com/07prajwal2000/archboard'

/** The large diagram that leads the page. Opened like a template, but kept in `examples/`. */
export const SHOWCASE = 'coding-agent-platform'

export const templates = [
  ['agent-harness', 'Agent harness', 'Production agent runtime with prompt, context compaction, gates, sandbox, evals, and traces.'],
  ['advanced-rag', 'Advanced RAG', 'Hybrid BM25+dense retrieval, cross-encoder reranking, context packing, and citations.'],
  ['microservices', 'Microservices with gateway & queue', 'API gateway routing to domain services with async event queue.'],
  ['ecommerce-schema', 'E-commerce schema', 'Relational tables with foreign-key arrows pinned to columns and crow’s foot heads.'],
  ['crud-rest-api', 'CRUD REST API', 'Client, resource API with request/response bodies, service, and DB.'],
  ['login-wireframe', 'Login screen wireframe', 'Clean browser wireframe for sign-in with email, password, and SSO.'],
] as const

/** Action id, key as the actions list has it, what it does. */
export const shortcuts = [
  ['ui.palette', 'mod+k', 'Command palette'],
  ['ui.insert', '/', 'Insert a component'],
  ['tool.arrow', 'a', 'Arrow'],
  ['tool.rect', 'r', 'Rectangle'],
  ['edit.duplicate', 'mod+d', 'Duplicate the selection'],
  ['view.zoomFit', 'shift+1', 'Zoom to fit'],
  ['tool.laser', 'k', 'Laser pointer'],
  ['ui.shortcuts', '?', 'All shortcuts'],
] as const

export const tools = [
  'describe_document', 'list_catalog', 'insert_catalog_item', 'add_elements', 'draw_mermaid', 'update_elements', 'delete_elements', 'connect', 'auto_layout',
  'zoom_to_fit', 'undo', 'import_sql', 'export_sql', 'import_openapi', 'export_openapi', 'search_cloud_icons', 'insert_cloud_icon',
]

/** Part of what the app exports for the e-commerce template. */
export const sql = `CREATE TABLE "orders" (
  "id" uuid PRIMARY KEY,
  "user_id" uuid NOT NULL REFERENCES "users" ("id"),
  "status" text NOT NULL,
  "total_cents" integer NOT NULL,
  "created_at" timestamptz NOT NULL
);`

export const agentCode = `archboard.call('import_sql', { sql })
archboard.call('auto_layout', {})
archboard.call('describe_document', {})`
