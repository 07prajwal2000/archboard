import { describe, expect, test } from 'vitest'
import { makeElement, type ElementInput } from '../core/commands'
import type { ApiElement, Element, LineElement, TableElement } from '../core/types'
import { elementsToOpenApi, elementsToSql, elementsToSqlWithWarnings, openApiToElements, sqlToElements } from './index'

function materialize(inputs: ElementInput[]): Element[] {
  return inputs.map(makeElement)
}

function assertNoOverlaps(els: Element[]) {
  const boxes = els.filter((e) => e.type === 'table' || e.type === 'api')
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i]
      const b = boxes[j]
      const overlapX = a.x < b.x + b.w && a.x + a.w > b.x
      const overlapY = a.y < b.y + b.h && a.y + a.h > b.y
      expect(overlapX && overlapY, `overlap between ${a.id} and ${b.id}`).toBe(false)
    }
  }
}

function tableSummary(els: Element[]) {
  const tables = els.filter((e): e is TableElement => e.type === 'table')
  const byId = new Map(tables.map((t) => [t.id, t]))
  const tableRows = tables
    .map((t) => ({
      name: t.name,
      columns: t.columns.map((c) => ({
        name: c.name,
        dataType: c.dataType,
        pk: c.pk,
        fk: c.fk,
        unique: c.unique,
        nullable: c.nullable,
      })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
  const fks = els
    .filter((e): e is LineElement => e.type === 'arrow' && Boolean(e.start && e.end))
    .map((a) => {
      const sT = byId.get(a.start!.elementId)!
      const eT = byId.get(a.end!.elementId)!
      const sC = sT.columns.find((c) => c.id === a.start!.portId)!.name
      const eC = eT.columns.find((c) => c.id === a.end!.portId)!.name
      return `${sT.name}.${sC}->${eT.name}.${eC}`
    })
    .sort()
  return { tableRows, fks }
}

describe('sqlToElements and elementsToSql', () => {
  test('parses Postgres DDL with schemas, comments, composite keys, types with args, forward refs, and ALTER TABLE', () => {
    const sql = `
      -- Leading comment
      CREATE EXTENSION IF NOT EXISTS "pgcrypto";
      CREATE TYPE order_status AS ENUM ('pending', 'paid');

      /* Forward reference from orders to users */
      CREATE TABLE "public"."orders" (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        total numeric(10, 2) NOT NULL CHECK (total >= 0),
        status character varying(32) NOT NULL DEFAULT 'pending',
        tags text[] NULL
      );

      CREATE TABLE "public"."users" (
        id uuid PRIMARY KEY,
        email text UNIQUE NOT NULL,
        profile jsonb,
        created_at timestamp with time zone NOT NULL DEFAULT now()
      );

      CREATE TABLE "public"."order_items" (
        order_id uuid NOT NULL,
        product_id uuid NOT NULL,
        qty integer NOT NULL,
        PRIMARY KEY (order_id, product_id),
        CONSTRAINT fk_item_order FOREIGN KEY (order_id) REFERENCES "public"."orders" (id)
      );

      CREATE TABLE "public"."products" (
        id uuid PRIMARY KEY,
        sku text UNIQUE NOT NULL
      );

      ALTER TABLE "public"."order_items"
        ADD CONSTRAINT fk_item_product FOREIGN KEY (product_id) REFERENCES "public"."products" (id);

      CREATE INDEX idx_orders_user ON "public"."orders" (user_id);
      CREATE FUNCTION noop() RETURNS void LANGUAGE plpgsql AS $$ BEGIN END; $$;
    `

    const res = sqlToElements(sql)
    expect(res.elements.length).toBeGreaterThan(0)
    const els = materialize(res.elements)
    assertNoOverlaps(els)

    const summary = tableSummary(els)
    expect(summary.tableRows.map((t) => t.name)).toEqual([
      'public.order_items',
      'public.orders',
      'public.products',
      'public.users',
    ])

    const items = summary.tableRows.find((t) => t.name === 'public.order_items')!
    expect(items.columns.filter((c) => c.pk).map((c) => c.name)).toEqual(['order_id', 'product_id'])
    expect(items.columns.filter((c) => c.fk).map((c) => c.name)).toEqual(['order_id', 'product_id'])

    const orders = summary.tableRows.find((t) => t.name === 'public.orders')!
    expect(orders.columns.find((c) => c.name === 'total')?.dataType).toBe('numeric(10, 2)')
    expect(orders.columns.find((c) => c.name === 'status')?.dataType).toBe('character varying(32)')
    expect(orders.columns.find((c) => c.name === 'tags')?.dataType).toBe('text[]')
    expect(orders.columns.find((c) => c.name === 'tags')?.nullable).toBe(true)

    expect(summary.fks).toEqual([
      'public.orders.id->public.order_items.order_id',
      'public.products.id->public.order_items.product_id',
      'public.users.id->public.orders.user_id',
    ])

    // Warnings emitted for unmodeled DDL constructs
    const warningText = res.warnings.map((w) => w.message).join('\n')
    expect(warningText).toContain('Default value')
    expect(warningText).toContain('CHECK constraint')
    expect(warningText).toContain('ON DELETE CASCADE')
    expect(warningText).toContain('INDEX')

    // Round trip: import -> export -> import
    const ddl = elementsToSql(els)
    expect(ddl.indexOf('"public"."users"')).toBeLessThan(ddl.indexOf('"public"."orders"'))
    const res2 = sqlToElements(ddl)
    const els2 = materialize(res2.elements)
    expect(tableSummary(els2)).toEqual(summary)
  })

  test('tolerates MySQL and SQLite syntax', () => {
    const sql = `
      # MySQL sample
      CREATE TABLE \`accounts\` (
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`name\` varchar(120) NOT NULL COMMENT 'Account name',
        PRIMARY KEY (\`id\`),
        KEY \`idx_name\` (\`name\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

      CREATE TABLE [tokens] (
        [id] integer PRIMARY KEY AUTOINCREMENT,
        [account_id] integer NOT NULL REFERENCES [accounts]([id])
      ) STRICT;
    `
    const res = sqlToElements(sql)
    const els = materialize(res.elements)
    assertNoOverlaps(els)
    const summary = tableSummary(els)
    expect(summary.tableRows.map((t) => t.name)).toEqual(['accounts', 'tokens'])
    expect(summary.fks).toEqual(['accounts.id->tokens.account_id'])
    expect(res.warnings.some((w) => w.message.includes('Index'))).toBe(true)
    expect(res.warnings.some((w) => w.message.includes('COMMENT'))).toBe(true)
  })

  test('handles cyclic references and quotes weird identifiers on export', () => {
    const sql = `
      CREATE TABLE "a" (id int PRIMARY KEY, b_id int REFERENCES "b"(id));
      CREATE TABLE "b" (id int PRIMARY KEY, a_id int REFERENCES "a"(id));
      CREATE TABLE "odd""name" ("my col" text PRIMARY KEY, parent_id text REFERENCES "odd""name"("my col"));
    `
    const res = sqlToElements(sql)
    const els = materialize(res.elements)
    const ddl = elementsToSql(els)
    expect(ddl).toContain('ALTER TABLE')
    expect(ddl).toContain('"odd""name"')
    expect(ddl).toContain('"my col"')

    // Cycle round trips identically
    const res2 = sqlToElements(ddl)
    expect(tableSummary(materialize(res2.elements))).toEqual(tableSummary(els))
  })

  test('exports composite foreign keys as table-level constraints and round-trips', () => {
    const sql = `
      CREATE TABLE users (tenant_id uuid, id bigint, PRIMARY KEY (tenant_id, id));
      CREATE TABLE posts (t uuid, u bigint, FOREIGN KEY (t, u) REFERENCES users (tenant_id, id));
    `
    const res = sqlToElements(sql)
    const els = materialize(res.elements)
    const { sql: ddl, warnings } = elementsToSqlWithWarnings(els)
    expect(warnings).toEqual([])
    expect(ddl).toContain('FOREIGN KEY ("t", "u") REFERENCES "users" ("tenant_id", "id")')
    expect(ddl).not.toContain('"t" uuid REFERENCES')
    expect(ddl).not.toContain('"u" bigint REFERENCES')

    const res2 = sqlToElements(ddl)
    expect(tableSummary(materialize(res2.elements))).toEqual(tableSummary(els))
  })

  test('exports two separate composite FKs to the same parent (with and without groupIds)', () => {
    const sql = `
      CREATE TABLE users (tenant_id uuid, id bigint, PRIMARY KEY (tenant_id, id));
      CREATE TABLE posts (
        id uuid PRIMARY KEY,
        author_tenant_id uuid NOT NULL,
        author_id bigint NOT NULL,
        editor_tenant_id uuid,
        editor_id bigint,
        FOREIGN KEY (author_tenant_id, author_id) REFERENCES users (tenant_id, id),
        FOREIGN KEY (editor_tenant_id, editor_id) REFERENCES users (tenant_id, id)
      );
    `
    const res = sqlToElements(sql)
    const els = materialize(res.elements)
    const exp1 = elementsToSqlWithWarnings(els)
    expect(exp1.warnings).toEqual([])
    expect(exp1.sql).toContain('FOREIGN KEY ("author_tenant_id", "author_id") REFERENCES "users" ("tenant_id", "id")')
    expect(exp1.sql).toContain('FOREIGN KEY ("editor_tenant_id", "editor_id") REFERENCES "users" ("tenant_id", "id")')

    // Strip groupIds to verify stem-based disambiguation works on hand-drawn arrows too.
    const ungrouped = els.map((e) => (e.type === 'arrow' ? { ...e, groupIds: [] } : e))
    const exp2 = elementsToSqlWithWarnings(ungrouped)
    expect(exp2.warnings).toEqual([])
    expect(exp2.sql).toContain('FOREIGN KEY ("author_tenant_id", "author_id") REFERENCES "users" ("tenant_id", "id")')
    expect(exp2.sql).toContain('FOREIGN KEY ("editor_tenant_id", "editor_id") REFERENCES "users" ("tenant_id", "id")')
  })

  test('warns and omits invalid SQL for ambiguous composite FKs and non-key references', () => {
    const users = makeElement({
      type: 'table',
      id: 'u',
      name: 'users',
      columns: [
        { id: 'u_t', name: 'tenant_id', dataType: 'uuid', pk: true, fk: false, unique: false, nullable: false },
        { id: 'u_i', name: 'id', dataType: 'bigint', pk: true, fk: false, unique: false, nullable: false },
        { id: 'u_n', name: 'display_name', dataType: 'text', pk: false, fk: false, unique: false, nullable: true },
      ],
    })
    const posts = makeElement({
      type: 'table',
      id: 'p',
      name: 'posts',
      columns: [
        { id: 'p_a', name: 'x1', dataType: 'uuid', pk: false, fk: true, unique: false, nullable: false },
        { id: 'p_b', name: 'x2', dataType: 'bigint', pk: false, fk: true, unique: false, nullable: false },
        { id: 'p_c', name: 'y1', dataType: 'uuid', pk: false, fk: true, unique: false, nullable: false },
        { id: 'p_d', name: 'y2', dataType: 'bigint', pk: false, fk: true, unique: false, nullable: false },
        { id: 'p_bad', name: 'owner_name', dataType: 'text', pk: false, fk: true, unique: false, nullable: true },
      ],
    })
    const arrow = (fromPort: string, toPort: string) =>
      makeElement({
        type: 'arrow',
        start: { elementId: 'u', anchor: [1, 0.5], portId: fromPort },
        end: { elementId: 'p', anchor: [0, 0.5], portId: toPort },
        startHead: 'one',
        endHead: 'many',
      })

    const res = elementsToSqlWithWarnings([
      users,
      posts,
      arrow('u_t', 'p_a'),
      arrow('u_i', 'p_b'),
      arrow('u_t', 'p_c'),
      arrow('u_i', 'p_d'),
      arrow('u_n', 'p_bad'),
    ])
    expect(res.warnings.length).toBeGreaterThanOrEqual(2)
    expect(res.sql).toContain('-- WARNING:')
    expect(res.sql).not.toContain('REFERENCES "users" ("tenant_id")')
    expect(res.sql).not.toContain('REFERENCES "users" ("display_name")')
  })

  test('handles cycle involving a composite foreign key via ALTER TABLE', () => {
    const sql = `
      CREATE TABLE users (tenant_id uuid, id bigint, pinned_post_id uuid, PRIMARY KEY (tenant_id, id));
      CREATE TABLE posts (id uuid PRIMARY KEY, t uuid NOT NULL, u bigint NOT NULL, FOREIGN KEY (t, u) REFERENCES users (tenant_id, id));
      ALTER TABLE users ADD CONSTRAINT fk_pinned FOREIGN KEY (pinned_post_id) REFERENCES posts (id);
    `
    const els = materialize(sqlToElements(sql).elements)
    const exp = elementsToSqlWithWarnings(els)
    expect(exp.warnings).toEqual([])
    expect(exp.sql).toContain('ALTER TABLE')
    expect(exp.sql).toContain('FOREIGN KEY ("t", "u") REFERENCES "users" ("tenant_id", "id")')
    const reimported = materialize(sqlToElements(exp.sql).elements)
    expect(tableSummary(reimported)).toEqual(tableSummary(els))
  })

  test('never throws on malformed or oversized SQL', () => {
    expect(() => sqlToElements('CREATE TABLE ((( ;;; "unclosed')).not.toThrow()
    expect(sqlToElements('').elements).toEqual([])
    const huge = 'CREATE TABLE t (id int);\n'.repeat(120_000)
    const bigRes = sqlToElements(huge)
    expect(bigRes.elements).toEqual([])
    expect(bigRes.warnings.length).toBeGreaterThan(0)
  })
})

describe('openApiToElements and elementsToOpenApi', () => {
  test('imports OpenAPI 3.1 JSON grouped by tag with $ref and cyclic $ref resolution', () => {
    const spec = {
      openapi: '3.1.0',
      info: { title: 'Shop API', version: '1.0.0' },
      servers: [{ url: 'https://api.shop.test/v1' }],
      paths: {
        '/users': {
          get: {
            tags: ['Users'],
            summary: 'List users',
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: { type: 'array', items: { $ref: '#/components/schemas/User' } },
                  },
                },
              },
            },
          },
          post: {
            tags: ['Users'],
            summary: 'Create user',
            requestBody: {
              content: {
                'application/json': {
                  example: { email: 'a@b.com', name: 'Ada' },
                },
              },
            },
            responses: {
              '201': { $ref: '#/components/responses/UserCreated' },
            },
          },
        },
        '/nodes': {
          get: {
            tags: ['Graph'],
            summary: 'Fetch cyclic node',
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/TreeNode' },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          User: {
            type: 'object',
            properties: {
              id: { type: 'string', format: 'uuid' },
              email: { type: 'string', format: 'email' },
            },
          },
          TreeNode: {
            type: 'object',
            properties: {
              id: { type: 'integer' },
              parent: { $ref: '#/components/schemas/TreeNode' },
            },
          },
        },
        responses: {
          UserCreated: {
            description: 'Created',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/User' },
              },
            },
          },
        },
      },
    }

    const res = openApiToElements(JSON.stringify(spec))
    const els = materialize(res.elements)
    assertNoOverlaps(els)
    const apis = els.filter((e): e is ApiElement => e.type === 'api')
    expect(apis.map((a) => a.name)).toEqual(['Users', 'Graph'])
    expect(apis[0].baseUrl).toBe('https://api.shop.test/v1')
    expect(apis[0].endpoints).toHaveLength(2)
    expect(apis[0].endpoints[1].request).toContain('"email": "a@b.com"')
    expect(apis[1].endpoints[0].response).toContain('[circular: TreeNode]')
    expect(res.warnings.some((w) => w.message.includes('Cyclic $ref'))).toBe(true)

    // Round trip: import -> export -> import
    const exported = elementsToOpenApi(els, 'Shop API')
    expect(exported.warnings).toEqual([])
    expect(exported.doc.openapi).toBe('3.1.0')
    expect(JSON.stringify(exported.doc)).not.toContain('"schema"')

    const res2 = openApiToElements(JSON.stringify(exported.doc))
    const apis2 = materialize(res2.elements).filter((e): e is ApiElement => e.type === 'api')
    const stripIds = (list: ApiElement[]) =>
      list
        .map((a) => ({
          name: a.name,
          baseUrl: a.baseUrl,
          endpoints: a.endpoints.map((e) => ({
            method: e.method, path: e.path, summary: e.summary, request: e.request, response: e.response,
          })),
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
    expect(stripIds(apis2)).toEqual(stripIds(apis))
  })

  test('skips WS endpoints with warning and carries free-text bodies without inventing schema', () => {
    const api = makeElement({
      type: 'api',
      name: 'Realtime',
      baseUrl: '/v1',
      endpoints: [
        { id: 'e1', method: 'POST', path: '/upload', summary: 'Upload CSV', request: 'Raw CSV bytes', response: 'Accepted 202' },
        { id: 'e2', method: 'WS', path: '/stream', summary: 'Events', request: '', response: '' },
      ],
    })
    const exported = elementsToOpenApi([api])
    expect(exported.warnings.some((w) => w.message.includes('WS'))).toBe(true)
    const op = exported.doc.paths['/upload']?.post as Record<string, unknown>
    expect(op).toBeTruthy()
    expect(exported.doc.paths['/stream']).toBeUndefined()
    expect(JSON.stringify(op)).not.toContain('"schema"')
    expect(JSON.stringify(op.requestBody)).toContain('Raw CSV bytes')
    expect(JSON.stringify(op.responses)).toContain('Accepted 202')
  })

  test('emits path parameters for {id} and converts Express-style :id paths', () => {
    const api = makeElement({
      type: 'api',
      name: 'Repos',
      baseUrl: '/v1',
      endpoints: [
        { id: 'e1', method: 'GET', path: '/users', summary: 'List', request: '', response: '' },
        { id: 'e2', method: 'GET', path: '/users/{id}', summary: 'Get user', request: '', response: '' },
        { id: 'e3', method: 'PATCH', path: '/orgs/:orgId/repos/{repo_id}', summary: 'Update repo', request: '', response: '' },
        { id: 'e4', method: 'DELETE', path: '/users/:id', summary: 'Delete user', request: '', response: '' },
      ],
    })
    const exported = elementsToOpenApi([api], 'Repos')
    expect(exported.warnings).toEqual([])
    expect(exported.doc.paths['/users']?.get).not.toHaveProperty('parameters')
    expect(exported.doc.paths['/users/:id']).toBeUndefined()
    expect(exported.doc.paths['/orgs/:orgId/repos/{repo_id}']).toBeUndefined()

    const getUser = exported.doc.paths['/users/{id}']?.get as Record<string, unknown>
    expect(getUser.parameters).toEqual([
      { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
    ])
    const delUser = exported.doc.paths['/users/{id}']?.delete as Record<string, unknown>
    expect(delUser.parameters).toEqual([
      { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
    ])
    const patchRepo = exported.doc.paths['/orgs/{orgId}/repos/{repo_id}']?.patch as Record<string, unknown>
    expect(patchRepo.parameters).toEqual([
      { name: 'orgId', in: 'path', required: true, schema: { type: 'string' } },
      { name: 'repo_id', in: 'path', required: true, schema: { type: 'string' } },
    ])
  })

  test('rejects YAML and malformed/oversized JSON without throwing', () => {
    const yamlRes = openApiToElements('openapi: 3.1.0\ninfo:\n  title: Test\n')
    expect(yamlRes.elements).toEqual([])
    expect(yamlRes.warnings[0]?.message).toMatch(/YAML/i)

    const badRes = openApiToElements('{ not json }')
    expect(badRes.elements).toEqual([])
    expect(badRes.warnings.length).toBeGreaterThan(0)

    const huge = '{"openapi":"3.1.0","paths":{},"pad":"' + 'x'.repeat(2_200_000) + '"}'
    const bigRes = openApiToElements(huge)
    expect(bigRes.elements).toEqual([])
    expect(bigRes.warnings.length).toBeGreaterThan(0)
  })
})
