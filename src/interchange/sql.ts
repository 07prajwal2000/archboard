/** Postgres-first SQL DDL importer/exporter (tolerates common MySQL and SQLite syntax). */
import type { ElementInput } from '../core/commands'
import type { Column, Element, LineElement, TableElement } from '../core/types'
import { shapes } from '../shapes'
import { layoutBoxes } from './layout'
import { MAX_INPUT_BYTES, makeId, utf8Bytes, type ImportResult, type Warning } from './types'

type TokenKind = 'word' | 'ident' | 'string' | 'number' | 'punct'
interface Token {
  kind: TokenKind
  value: string
  upper: string
  line: number
  quoted: boolean
}

const isIdentStart = (ch: string) => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_'
const isIdentPart = (ch: string) => isIdentStart(ch) || (ch >= '0' && ch <= '9') || ch === '$'
const isDigit = (ch: string) => ch >= '0' && ch <= '9'

function tokenize(sql: string, warnings: Warning[]): Token[] {
  const tokens: Token[] = []
  let i = 0
  let line = 1
  const n = sql.length

  while (i < n) {
    const ch = sql[i]

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f') {
      if (ch === '\n') line++
      i++
      continue
    }

    // Line comment: -- or MySQL #
    if ((ch === '-' && sql[i + 1] === '-') || ch === '#') {
      while (i < n && sql[i] !== '\n') i++
      continue
    }

    // Block comment: /* ... */
    if (ch === '/' && sql[i + 1] === '*') {
      const startLine = line
      i += 2
      let closed = false
      while (i < n) {
        if (sql[i] === '\n') line++
        if (sql[i] === '*' && sql[i + 1] === '/') {
          i += 2
          closed = true
          break
        }
        i++
      }
      if (!closed) warnings.push({ line: startLine, message: 'Unclosed block comment /* ... */.' })
      continue
    }

    // Postgres dollar-quoted string: $tag$...$tag$
    if (ch === '$') {
      const match = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/)
      if (match) {
        const tag = match[0]
        const startLine = line
        const end = sql.indexOf(tag, i + tag.length)
        if (end === -1) {
          warnings.push({ line: startLine, message: `Unclosed dollar-quoted string ${tag}.` })
          i = n
          continue
        }
        const raw = sql.slice(i + tag.length, end)
        for (let k = 0; k < raw.length; k++) if (raw[k] === '\n') line++
        tokens.push({ kind: 'string', value: raw, upper: raw.toUpperCase(), line: startLine, quoted: true })
        i = end + tag.length
        continue
      }
    }

    // Single-quoted string literal
    if (ch === "'") {
      const startLine = line
      i++
      let val = ''
      let closed = false
      while (i < n) {
        const c = sql[i]
        if (c === '\n') line++
        if (c === '\\' && i + 1 < n) {
          val += sql[i + 1]
          i += 2
          continue
        }
        if (c === "'") {
          if (sql[i + 1] === "'") {
            val += "'"
            i += 2
            continue
          }
          i++
          closed = true
          break
        }
        val += c
        i++
      }
      if (!closed) warnings.push({ line: startLine, message: 'Unclosed string literal.' })
      tokens.push({ kind: 'string', value: val, upper: val.toUpperCase(), line: startLine, quoted: true })
      continue
    }

    // Double-quoted (Postgres/ANSI) or backtick-quoted (MySQL) identifier
    if (ch === '"' || ch === '`') {
      const quote = ch
      const startLine = line
      i++
      let val = ''
      let closed = false
      while (i < n) {
        const c = sql[i]
        if (c === '\n') line++
        if (c === quote) {
          if (sql[i + 1] === quote) {
            val += quote
            i += 2
            continue
          }
          i++
          closed = true
          break
        }
        val += c
        i++
      }
      if (!closed) warnings.push({ line: startLine, message: `Unclosed quoted identifier (${quote}).` })
      tokens.push({ kind: 'ident', value: val, upper: val.toUpperCase(), line: startLine, quoted: true })
      continue
    }

    // Bracket: array suffix (`text[]`) vs quoted identifier (`[user name]`)
    if (ch === '[') {
      const prev = tokens.at(-1)
      const looksLikeArray =
        prev &&
        (prev.kind === 'word' || prev.kind === 'ident' || prev.value === ')' || prev.value === ']') &&
        (sql[i + 1] === ']' || (isDigit(sql[i + 1] ?? '') && sql.slice(i + 1).match(/^\d+\]/)))
      if (looksLikeArray) {
        tokens.push({ kind: 'punct', value: '[', upper: '[', line, quoted: false })
        i++
        continue
      }
      const startLine = line
      const end = sql.indexOf(']', i + 1)
      if (end !== -1 && !sql.slice(i + 1, end).includes('\n')) {
        const val = sql.slice(i + 1, end)
        tokens.push({ kind: 'ident', value: val, upper: val.toUpperCase(), line: startLine, quoted: true })
        i = end + 1
        continue
      }
      tokens.push({ kind: 'punct', value: '[', upper: '[', line, quoted: false })
      i++
      continue
    }

    if ('(),;.=]'.includes(ch)) {
      tokens.push({ kind: 'punct', value: ch, upper: ch, line, quoted: false })
      i++
      continue
    }

    if (isDigit(ch)) {
      const start = i
      while (i < n && (isDigit(sql[i]) || sql[i] === '.')) i++
      const val = sql.slice(start, i)
      tokens.push({ kind: 'number', value: val, upper: val, line, quoted: false })
      continue
    }

    if (isIdentStart(ch)) {
      const start = i
      while (i < n && isIdentPart(sql[i])) i++
      const val = sql.slice(start, i)
      tokens.push({ kind: 'word', value: val, upper: val.toUpperCase(), line, quoted: false })
      continue
    }

    // Any other operator/symbol character.
    tokens.push({ kind: 'punct', value: ch, upper: ch, line, quoted: false })
    i++
  }

  return tokens
}

function splitStatements(tokens: Token[]): Token[][] {
  const stmts: Token[][] = []
  let cur: Token[] = []
  let depth = 0
  for (const tok of tokens) {
    if (tok.kind === 'punct' && tok.value === '(') depth++
    else if (tok.kind === 'punct' && tok.value === ')') depth = Math.max(0, depth - 1)
    if (tok.kind === 'punct' && tok.value === ';' && depth === 0) {
      if (cur.length) stmts.push(cur)
      cur = []
      continue
    }
    cur.push(tok)
  }
  if (cur.length) stmts.push(cur)
  return stmts
}

function splitTopLevelCommas(tokens: Token[]): Token[][] {
  const parts: Token[][] = []
  let cur: Token[] = []
  let depth = 0
  for (const tok of tokens) {
    if (tok.kind === 'punct' && tok.value === '(') depth++
    else if (tok.kind === 'punct' && tok.value === ')') depth = Math.max(0, depth - 1)
    if (tok.kind === 'punct' && tok.value === ',' && depth === 0) {
      if (cur.length) parts.push(cur)
      cur = []
      continue
    }
    cur.push(tok)
  }
  if (cur.length) parts.push(cur)
  return parts
}

function findMatchingParen(tokens: Token[], openIndex: number): number {
  let depth = 0
  for (let i = openIndex; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.kind === 'punct' && t.value === '(') depth++
    else if (t.kind === 'punct' && t.value === ')') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

function readQualifiedName(tokens: Token[], start: number): { name: string; bare: string; next: number } | null {
  const parts: string[] = []
  let i = start
  while (i < tokens.length) {
    const t = tokens[i]
    if (t.kind !== 'word' && t.kind !== 'ident') break
    parts.push(t.value)
    i++
    if (i < tokens.length && tokens[i].kind === 'punct' && tokens[i].value === '.') {
      i++
      continue
    }
    break
  }
  if (!parts.length) return null
  return { name: parts.join('.'), bare: parts.at(-1)!, next: i }
}

function readIdentList(tokens: Token[], openIndex: number): { cols: string[]; next: number } | null {
  if (tokens[openIndex]?.value !== '(') return null
  const close = findMatchingParen(tokens, openIndex)
  if (close === -1) return null
  const inner = tokens.slice(openIndex + 1, close)
  const cols: string[] = []
  for (const part of splitTopLevelCommas(inner)) {
    const first = part[0]
    if (!first) continue
    if (first.kind === 'word' || first.kind === 'ident') cols.push(first.value)
  }
  return { cols, next: close + 1 }
}

const COLUMN_CONSTRAINT_STARTERS = new Set([
  'PRIMARY', 'NOT', 'NULL', 'UNIQUE', 'REFERENCES', 'DEFAULT', 'CHECK',
  'CONSTRAINT', 'GENERATED', 'AUTO_INCREMENT', 'AUTOINCREMENT', 'IDENTITY',
  'COLLATE', 'COMMENT', 'DEFERRABLE', 'INITIALLY', 'USING', 'ENGINE',
])

function formatTypeTokens(tokens: Token[]): string {
  let out = ''
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    const prev = tokens[i - 1]
    const val = t.kind === 'string' ? `'${t.value.replaceAll("'", "''")}'` : t.value
    const noSpaceBefore =
      !prev ||
      val === '(' ||
      val === ')' ||
      val === ',' ||
      val === '[' ||
      val === ']' ||
      val === '.' ||
      prev.value === '(' ||
      prev.value === '[' ||
      prev.value === '.'
    out += noSpaceBefore ? val : ` ${val}`
  }
  return out.trim()
}

interface ParsedTable {
  id: string
  name: string
  bare: string
  line: number
  columns: Column[]
  colMap: Map<string, Column>
}

interface PendingFk {
  srcTableName: string
  srcCols: string[]
  dstTableName: string
  dstCols: string[]
  line: number
}

function addOrFindTable(
  tables: ParsedTable[],
  byFull: Map<string, ParsedTable>,
  byBare: Map<string, ParsedTable[]>,
  name: string,
  line: number,
): ParsedTable {
  const key = name.toLowerCase()
  const existing = byFull.get(key)
  if (existing) return existing
  const bare = name.includes('.') ? name.split('.').at(-1)! : name
  const table: ParsedTable = {
    id: makeId('tbl', tables.length + 1),
    name,
    bare,
    line,
    columns: [],
    colMap: new Map(),
  }
  tables.push(table)
  byFull.set(key, table)
  const bareKey = bare.toLowerCase()
  const list = byBare.get(bareKey) ?? []
  list.push(table)
  byBare.set(bareKey, list)
  return table
}

function resolveTable(
  name: string,
  byFull: Map<string, ParsedTable>,
  byBare: Map<string, ParsedTable[]>,
): ParsedTable | null {
  const exact = byFull.get(name.toLowerCase())
  if (exact) return exact
  const bare = (name.includes('.') ? name.split('.').at(-1)! : name).toLowerCase()
  const matches = byBare.get(bare)
  if (matches && matches.length === 1) return matches[0]
  return null
}

function parseReferentialAction(tokens: Token[], start: number, line: number, warnings: Warning[]): number {
  let i = start
  while (i + 1 < tokens.length && tokens[i].upper === 'ON' && (tokens[i + 1].upper === 'DELETE' || tokens[i + 1].upper === 'UPDATE')) {
    const verb = tokens[i + 1].upper
    i += 2
    const actionParts: string[] = []
    if (i < tokens.length) {
      actionParts.push(tokens[i].upper)
      if ((tokens[i].upper === 'SET' || tokens[i].upper === 'NO') && i + 1 < tokens.length) {
        i++
        actionParts.push(tokens[i].upper)
      }
      i++
    }
    const action = actionParts.join(' ')
    if (action && action !== 'NO ACTION') {
      warnings.push({ line, message: `ON ${verb} ${action} action is not stored in the diagram model.` })
    }
  }
  // Consume optional deferrability clauses
  while (i < tokens.length) {
    const u = tokens[i].upper
    if (u === 'NOT' && tokens[i + 1]?.upper === 'DEFERRABLE') i += 2
    else if (u === 'DEFERRABLE') i++
    else if (u === 'INITIALLY' && i + 1 < tokens.length) i += 2
    else if (u === 'MATCH' && i + 1 < tokens.length) i += 2
    else break
  }
  return i
}

function parseColumnDef(
  tokens: Token[],
  table: ParsedTable,
  pendingFks: PendingFk[],
  warnings: Warning[],
): Column | null {
  const first = tokens[0]
  if (!first || (first.kind !== 'word' && first.kind !== 'ident')) return null
  const colName = first.value
  const line = first.line
  let i = 1

  // Read type tokens until a column constraint keyword at paren depth 0.
  const typeTokens: Token[] = []
  let depth = 0
  while (i < tokens.length) {
    const t = tokens[i]
    if (t.kind === 'punct' && t.value === '(') depth++
    else if (t.kind === 'punct' && t.value === ')') depth = Math.max(0, depth - 1)
    if (depth === 0 && t.kind === 'word' && !t.quoted && COLUMN_CONSTRAINT_STARTERS.has(t.upper)) {
      break
    }
    typeTokens.push(t)
    i++
  }

  // Strip trailing MySQL modifiers if present after type args cleanly (keep them readable in dataType).
  if (!typeTokens.length) {
    warnings.push({ line, message: `Column "${colName}" in table "${table.name}" has no type.` })
  }
  const cleanType = formatTypeTokens(typeTokens)

  const col: Column = {
    id: `${table.id}_c${table.columns.length + 1}`,
    name: colName,
    dataType: cleanType || 'text',
    pk: false,
    fk: false,
    unique: false,
    nullable: true,
  }

  // Inline column constraints
  while (i < tokens.length) {
    const t = tokens[i]
    const u = t.upper

    if (t.kind === 'word' && u === 'CONSTRAINT') {
      i += 2
      continue
    }
    if (u === 'PRIMARY' && tokens[i + 1]?.upper === 'KEY') {
      col.pk = true
      col.nullable = false
      i += 2
      continue
    }
    if (u === 'NOT' && tokens[i + 1]?.upper === 'NULL') {
      col.nullable = false
      i += 2
      continue
    }
    if (u === 'NULL') {
      col.nullable = true
      i++
      continue
    }
    if (u === 'UNIQUE') {
      col.unique = true
      i++
      if (tokens[i]?.upper === 'KEY') i++
      continue
    }
    if (u === 'REFERENCES') {
      const target = readQualifiedName(tokens, i + 1)
      if (!target) {
        warnings.push({ line: t.line, message: `Invalid REFERENCES clause on column "${colName}".` })
        i++
        continue
      }
      i = target.next
      let dstCols: string[] = []
      if (tokens[i]?.value === '(') {
        const list = readIdentList(tokens, i)
        if (list) {
          dstCols = list.cols
          i = list.next
        }
      }
      col.fk = true
      pendingFks.push({
        srcTableName: table.name,
        srcCols: [col.name],
        dstTableName: target.name,
        dstCols,
        line: t.line,
      })
      i = parseReferentialAction(tokens, i, t.line, warnings)
      continue
    }
    if (u === 'DEFAULT') {
      warnings.push({ line: t.line, message: `Default value on "${table.name}.${col.name}" is not stored in the diagram model.` })
      i++
      let d = 0
      while (i < tokens.length) {
        const cur = tokens[i]
        if (cur.value === '(') d++
        else if (cur.value === ')') d = Math.max(0, d - 1)
        if (d === 0 && cur.kind === 'word' && !cur.quoted && COLUMN_CONSTRAINT_STARTERS.has(cur.upper)) break
        i++
      }
      continue
    }
    if (u === 'CHECK') {
      warnings.push({ line: t.line, message: `CHECK constraint on "${table.name}.${col.name}" is not stored in the diagram model.` })
      i++
      if (tokens[i]?.value === '(') {
        const close = findMatchingParen(tokens, i)
        i = close === -1 ? tokens.length : close + 1
      }
      continue
    }
    if (u === 'AUTO_INCREMENT' || u === 'AUTOINCREMENT' || u === 'IDENTITY') {
      i++
      continue
    }
    if (u === 'GENERATED') {
      warnings.push({ line: t.line, message: `GENERATED column/identity clause on "${table.name}.${col.name}" is not stored in the diagram model.` })
      i++
      let d = 0
      while (i < tokens.length) {
        const cur = tokens[i]
        if (cur.value === '(') d++
        else if (cur.value === ')') d = Math.max(0, d - 1)
        if (d === 0 && cur.kind === 'word' && !cur.quoted && COLUMN_CONSTRAINT_STARTERS.has(cur.upper) && cur.upper !== 'DEFAULT') break
        i++
      }
      continue
    }
    if (u === 'COLLATE' || u === 'COMMENT') {
      warnings.push({ line: t.line, message: `${u} on "${table.name}.${col.name}" is not stored in the diagram model.` })
      i += 2
      continue
    }
    if (u === 'ON' && (tokens[i + 1]?.upper === 'DELETE' || tokens[i + 1]?.upper === 'UPDATE')) {
      i = parseReferentialAction(tokens, i, t.line, warnings)
      continue
    }
    i++
  }

  return col
}

function applyTableConstraint(
  tokens: Token[],
  table: ParsedTable,
  pendingFks: PendingFk[],
  warnings: Warning[],
): boolean {
  let i = 0
  if (!tokens.length) return true

  // Named constraint prefix: CONSTRAINT <name> ...
  let hasConstraintKeyword = false
  if (tokens[i].kind === 'word' && !tokens[i].quoted && tokens[i].upper === 'CONSTRAINT') {
    hasConstraintKeyword = true
    i += 2
  }
  const head = tokens[i]
  if (!head || head.kind !== 'word' || head.quoted) return hasConstraintKeyword

  const u = head.upper

  if (u === 'PRIMARY' && tokens[i + 1]?.upper === 'KEY') {
    const open = tokens.findIndex((t, idx) => idx > i && t.value === '(')
    if (open !== -1) {
      const list = readIdentList(tokens, open)
      if (list) {
        for (const name of list.cols) {
          const col = table.colMap.get(name.toLowerCase())
          if (col) {
            col.pk = true
            col.nullable = false
          } else {
            warnings.push({ line: head.line, message: `PRIMARY KEY references unknown column "${name}" in "${table.name}".` })
          }
        }
      }
    }
    return true
  }

  if (u === 'UNIQUE') {
    const open = tokens.findIndex((t, idx) => idx > i && t.value === '(')
    if (open !== -1) {
      const list = readIdentList(tokens, open)
      if (list) {
        if (list.cols.length > 1) {
          warnings.push({
            line: head.line,
            message: `Composite UNIQUE (${list.cols.join(', ')}) on "${table.name}" is represented as per-column unique flags.`,
          })
        }
        for (const name of list.cols) {
          const col = table.colMap.get(name.toLowerCase())
          if (col) col.unique = true
          else warnings.push({ line: head.line, message: `UNIQUE references unknown column "${name}" in "${table.name}".` })
        }
      }
    }
    return true
  }

  if (u === 'FOREIGN' && tokens[i + 1]?.upper === 'KEY') {
    const open = tokens.findIndex((t, idx) => idx > i && t.value === '(')
    if (open === -1) {
      warnings.push({ line: head.line, message: `Malformed FOREIGN KEY constraint in "${table.name}".` })
      return true
    }
    const srcList = readIdentList(tokens, open)
    if (!srcList) return true
    let j = srcList.next
    if (tokens[j]?.upper !== 'REFERENCES') {
      warnings.push({ line: head.line, message: `FOREIGN KEY in "${table.name}" is missing REFERENCES.` })
      return true
    }
    const target = readQualifiedName(tokens, j + 1)
    if (!target) {
      warnings.push({ line: head.line, message: `FOREIGN KEY in "${table.name}" has an invalid target table.` })
      return true
    }
    j = target.next
    let dstCols: string[] = []
    if (tokens[j]?.value === '(') {
      const dstList = readIdentList(tokens, j)
      if (dstList) {
        dstCols = dstList.cols
        j = dstList.next
      }
    }
    parseReferentialAction(tokens, j, head.line, warnings)
    pendingFks.push({
      srcTableName: table.name,
      srcCols: srcList.cols,
      dstTableName: target.name,
      dstCols,
      line: head.line,
    })
    return true
  }

  if (u === 'CHECK') {
    warnings.push({ line: head.line, message: `CHECK constraint on "${table.name}" is not stored in the diagram model.` })
    return true
  }

  if (u === 'EXCLUDE') {
    warnings.push({ line: head.line, message: `EXCLUDE constraint on "${table.name}" is not stored in the diagram model.` })
    return true
  }

  // MySQL inline indexes: KEY, INDEX, FULLTEXT, SPATIAL
  if (
    !hasConstraintKeyword &&
    (u === 'KEY' || u === 'INDEX' || u === 'FULLTEXT' || u === 'SPATIAL') &&
    tokens.some((t, idx) => idx > i && t.value === '(')
  ) {
    warnings.push({ line: head.line, message: `Index (${u}) on "${table.name}" is not stored in the diagram model.` })
    return true
  }

  return hasConstraintKeyword
}

/** Parses SQL DDL into `table` elements and column-port-bound foreign-key arrows with crow's foot heads. */
export function sqlToElements(sql: string): ImportResult {
  const warnings: Warning[] = []
  try {
    if (typeof sql !== 'string' || !sql.trim()) {
      return { elements: [], warnings }
    }
    if (utf8Bytes(sql) > MAX_INPUT_BYTES) {
      warnings.push({ message: `SQL input exceeds ${MAX_INPUT_BYTES / (1024 * 1024)} MiB limit.` })
      return { elements: [], warnings }
    }

    const tokens = tokenize(sql, warnings)
    const stmts = splitStatements(tokens)

    const tables: ParsedTable[] = []
    const byFull = new Map<string, ParsedTable>()
    const byBare = new Map<string, ParsedTable[]>()
    const pendingFks: PendingFk[] = []

    for (const stmt of stmts) {
      if (!stmt.length) continue
      const first = stmt[0]
      const u0 = first.upper

      if (u0 === 'CREATE') {
        let i = 1
        while (
          i < stmt.length &&
          ['TEMP', 'TEMPORARY', 'UNLOGGED', 'GLOBAL', 'LOCAL', 'EXTERNAL'].includes(stmt[i].upper)
        ) {
          i++
        }
        const kind = stmt[i]?.upper
        if (kind === 'TABLE') {
          i++
          if (stmt[i]?.upper === 'IF' && stmt[i + 1]?.upper === 'NOT' && stmt[i + 2]?.upper === 'EXISTS') {
            i += 3
          }
          const nameInfo = readQualifiedName(stmt, i)
          if (!nameInfo) {
            warnings.push({ line: first.line, message: 'Skipped CREATE TABLE with missing table name.' })
            continue
          }
          i = nameInfo.next
          if (stmt[i]?.value !== '(') {
            warnings.push({ line: first.line, message: `Skipped CREATE TABLE "${nameInfo.name}" (no column definition list).` })
            continue
          }
          const close = findMatchingParen(stmt, i)
          if (close === -1) {
            warnings.push({ line: first.line, message: `Unclosed "(" in CREATE TABLE "${nameInfo.name}".` })
            continue
          }
          const table = addOrFindTable(tables, byFull, byBare, nameInfo.name, first.line)
          const bodyParts = splitTopLevelCommas(stmt.slice(i + 1, close))
          const deferredConstraints: Token[][] = []

          for (const part of bodyParts) {
            if (!part.length) continue
            const p0 = part[0]
            if (
              p0.kind === 'word' &&
              !p0.quoted &&
              ['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK', 'EXCLUDE', 'KEY', 'INDEX', 'FULLTEXT', 'SPATIAL'].includes(p0.upper)
            ) {
              // Defer constraints so forward column references inside CREATE TABLE resolve cleanly.
              deferredConstraints.push(part)
              continue
            }
            const col = parseColumnDef(part, table, pendingFks, warnings)
            if (col) {
              const key = col.name.toLowerCase()
              if (table.colMap.has(key)) {
                warnings.push({ line: p0.line, message: `Duplicate column "${col.name}" in table "${table.name}".` })
              } else {
                table.columns.push(col)
                table.colMap.set(key, col)
              }
            }
          }

          for (const c of deferredConstraints) {
            applyTableConstraint(c, table, pendingFks, warnings)
          }
          continue
        }

        if (kind === 'UNIQUE' && stmt[i + 1]?.upper === 'INDEX') {
          warnings.push({ line: first.line, message: 'CREATE UNIQUE INDEX is not stored in the diagram model.' })
          continue
        }
        if (kind === 'INDEX' || kind === 'VIEW' || kind === 'MATERIALIZED' || kind === 'TRIGGER' || kind === 'TYPE' || kind === 'ENUM') {
          warnings.push({ line: first.line, message: `CREATE ${kind} is not stored in the diagram model.` })
          continue
        }
        continue
      }

      if (u0 === 'ALTER' && stmt[1]?.upper === 'TABLE') {
        let i = 2
        if (stmt[i]?.upper === 'IF' && stmt[i + 1]?.upper === 'EXISTS') i += 2
        if (stmt[i]?.upper === 'ONLY') i++
        const nameInfo = readQualifiedName(stmt, i)
        if (!nameInfo) continue
        const actions = splitTopLevelCommas(stmt.slice(nameInfo.next))

        for (const act of actions) {
          if (act[0]?.upper !== 'ADD') continue
          const rest = act.slice(1)
          if (!rest.length) continue
          const r0 = rest[0]
          if (r0.upper === 'COLUMN' || (!['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK', 'EXCLUDE'].includes(r0.upper) && rest.length >= 2)) {
            const table = resolveTable(nameInfo.name, byFull, byBare)
            if (!table) {
              warnings.push({ line: r0.line, message: `ALTER TABLE ADD COLUMN references unknown table "${nameInfo.name}".` })
              continue
            }
            let start = r0.upper === 'COLUMN' ? 1 : 0
            if (rest[start]?.upper === 'IF' && rest[start + 1]?.upper === 'NOT' && rest[start + 2]?.upper === 'EXISTS') {
              start += 3
            }
            const col = parseColumnDef(rest.slice(start), table, pendingFks, warnings)
            if (col && !table.colMap.has(col.name.toLowerCase())) {
              table.columns.push(col)
              table.colMap.set(col.name.toLowerCase(), col)
            }
            continue
          }

          // Constraint addition: handle FOREIGN KEY even if table was declared later.
          let ci = 0
          if (rest[ci]?.upper === 'CONSTRAINT') ci += 2
          if (rest[ci]?.upper === 'FOREIGN' && rest[ci + 1]?.upper === 'KEY') {
            const dummyTable: ParsedTable = {
              id: 'tmp', name: nameInfo.name, bare: nameInfo.bare, line: r0.line, columns: [], colMap: new Map(),
            }
            applyTableConstraint(rest, dummyTable, pendingFks, warnings)
            continue
          }
          const table = resolveTable(nameInfo.name, byFull, byBare)
          if (!table) {
            warnings.push({ line: r0.line, message: `ALTER TABLE references unknown table "${nameInfo.name}".` })
            continue
          }
          applyTableConstraint(rest, table, pendingFks, warnings)
        }
        continue
      }
    }

    // Resolve all pending foreign keys (including forward references and ALTER TABLE).
    const arrows: ElementInput[] = []
    const layoutEdges: { from: string; to: string }[] = []
    const seenFk = new Set<string>()
    let compositeGroupSeq = 1

    for (const fk of pendingFks) {
      const srcTable = resolveTable(fk.srcTableName, byFull, byBare)
      const dstTable = resolveTable(fk.dstTableName, byFull, byBare)
      if (!srcTable) {
        warnings.push({ line: fk.line, message: `Foreign key source table "${fk.srcTableName}" not found.` })
        continue
      }
      if (!dstTable) {
        warnings.push({ line: fk.line, message: `Foreign key in "${srcTable.name}" references missing table "${fk.dstTableName}".` })
        continue
      }

      const dstColNames = fk.dstCols.length ? fk.dstCols : dstTable.columns.filter((c) => c.pk).map((c) => c.name)
      if (!dstColNames.length) {
        warnings.push({ line: fk.line, message: `Cannot resolve target column for FK "${srcTable.name}" -> "${dstTable.name}".` })
        continue
      }
      if (fk.srcCols.length !== dstColNames.length) {
        warnings.push({ line: fk.line, message: `FK column count mismatch: "${srcTable.name}" (${fk.srcCols.join(', ')}) -> "${dstTable.name}" (${dstColNames.join(', ')}).` })
      }

      const srcPkCount = srcTable.columns.filter((c) => c.pk).length
      const pairs = Math.min(fk.srcCols.length, dstColNames.length)
      const isComposite = pairs > 1
      const fkGroupId = isComposite ? `fk_${compositeGroupSeq++}` : null

      for (let p = 0; p < pairs; p++) {
        const srcCol = srcTable.colMap.get(fk.srcCols[p].toLowerCase())
        const dstCol = dstTable.colMap.get(dstColNames[p].toLowerCase())
        if (!srcCol || !dstCol) {
          warnings.push({
            line: fk.line,
            message: `Unresolved FK column "${srcTable.name}.${fk.srcCols[p]}" -> "${dstTable.name}.${dstColNames[p]}".`,
          })
          continue
        }
        srcCol.fk = true
        const dedupeKey = `${dstTable.id}:${dstCol.id}->${srcTable.id}:${srcCol.id}`
        if (seenFk.has(dedupeKey)) continue
        seenFk.add(dedupeKey)

        const isOneToOne = !isComposite && (srcCol.unique || (srcCol.pk && srcPkCount === 1))
        const endHead = isOneToOne ? 'zero-one' : srcCol.nullable ? 'zero-many' : 'many'

        arrows.push({
          type: 'arrow',
          routing: 'elbow',
          start: { elementId: dstTable.id, anchor: [1, 0.5], portId: dstCol.id },
          end: { elementId: srcTable.id, anchor: [0, 0.5], portId: srcCol.id },
          startHead: 'one',
          endHead,
          text: '',
          ...(fkGroupId ? { groupIds: [fkGroupId] } : {}),
        })
        layoutEdges.push({ from: dstTable.id, to: srcTable.id })
      }
    }

    // Measure table sizes accurately via shapes.table.minSize.
    const tableSizes = tables.map((t) => {
      const dummy: TableElement = {
        id: t.id, type: 'table', name: t.name, columns: t.columns,
        x: 0, y: 0, w: 240, h: 0, angle: 0, groupIds: [], locked: false, frameId: null,
        style: { stroke: 'auto', fill: 'none', strokeWidth: 1.5, dash: 'solid', opacity: 1, radius: 6, fontSize: 13, font: 'sans', align: 'left' },
      }
      const min = shapes.table?.minSize?.(dummy) ?? { w: 260, h: 34 + Math.max(1, t.columns.length) * 26 }
      return { id: t.id, w: Math.max(248, min.w), h: min.h }
    })

    const positions = layoutBoxes(tableSizes, layoutEdges, { rankdir: 'LR', nodesep: 48, ranksep: 96 })
    const sizeMap = new Map(tableSizes.map((s) => [s.id, s]))

    const tableElements: ElementInput[] = tables.map((t) => {
      const pos = positions.get(t.id) ?? { x: 0, y: 0 }
      const size = sizeMap.get(t.id) ?? { w: 248, h: 60 }
      return {
        id: t.id,
        type: 'table',
        name: t.name,
        columns: t.columns,
        x: pos.x,
        y: pos.y,
        w: size.w,
        h: size.h,
      }
    })

    return { elements: [...tableElements, ...arrows], warnings }
  } catch (err) {
    warnings.push({ message: `Failed to parse SQL: ${err instanceof Error ? err.message : String(err)}` })
    return { elements: [], warnings }
  }
}

export function quoteIdent(name: string): string {
  const parts = name.split('.').filter(Boolean)
  if (!parts.length) return '""'
  return parts.map((p) => `"${p.replaceAll('"', '""')}"`).join('.')
}

interface ResolvedFk {
  arrow: LineElement
  child: TableElement
  childCol: Column
  parent: TableElement
  parentCol: Column
}

interface FkConstraint {
  child: TableElement
  parent: TableElement
  pairs: { childCol: Column; parentCol: Column }[]
}

export interface SqlExportResult {
  sql: string
  warnings: Warning[]
}

const isManyHead = (head: LineElement['startHead']) => head === 'many' || head === 'zero-many'
const isOneHead = (head: LineElement['startHead']) => head === 'one' || head === 'zero-one'

function resolveArrowFk(arrow: LineElement, tablesById: Map<string, TableElement>): ResolvedFk | null {
  if (!arrow.start || !arrow.end) return null
  const tStart = tablesById.get(arrow.start.elementId)
  const tEnd = tablesById.get(arrow.end.elementId)
  if (!tStart || !tEnd) return null

  const cStart = arrow.start.portId ? tStart.columns.find((c) => c.id === arrow.start!.portId) : tStart.columns.find((c) => c.pk)
  const cEnd = arrow.end.portId ? tEnd.columns.find((c) => c.id === arrow.end!.portId) : tEnd.columns.find((c) => c.pk)
  if (!cStart || !cEnd) return null

  // Determine direction: child references parent.
  if (cEnd.fk && !cEnd.pk && !(cStart.fk && !cStart.pk)) {
    return { arrow, child: tEnd, childCol: cEnd, parent: tStart, parentCol: cStart }
  }
  if (cStart.fk && !cStart.pk && !(cEnd.fk && !cEnd.pk)) {
    return { arrow, child: tStart, childCol: cStart, parent: tEnd, parentCol: cEnd }
  }
  if (isOneHead(arrow.startHead) && isManyHead(arrow.endHead)) {
    return { arrow, child: tEnd, childCol: cEnd, parent: tStart, parentCol: cStart }
  }
  if (isManyHead(arrow.startHead) && isOneHead(arrow.endHead)) {
    return { arrow, child: tStart, childCol: cStart, parent: tEnd, parentCol: cEnd }
  }
  if (cEnd.fk && !cStart.fk) {
    return { arrow, child: tEnd, childCol: cEnd, parent: tStart, parentCol: cStart }
  }
  if (cStart.fk && !cEnd.fk) {
    return { arrow, child: tStart, childCol: cStart, parent: tEnd, parentCol: cEnd }
  }
  return { arrow, child: tEnd, childCol: cEnd, parent: tStart, parentCol: cStart }
}

function fkStem(childColName: string, parentColName: string): string | null {
  const cLow = childColName.toLowerCase()
  const suffix = `_${parentColName.toLowerCase()}`
  if (cLow.length > suffix.length && cLow.endsWith(suffix)) {
    return cLow.slice(0, -suffix.length)
  }
  return null
}

function validateConstraint(
  child: TableElement,
  parent: TableElement,
  fks: ResolvedFk[],
  warnings: Warning[],
): FkConstraint | null {
  const pkCols = parent.columns.filter((c) => c.pk)
  const pkIds = new Set(pkCols.map((c) => c.id))
  const seenParent = new Set<string>()
  const seenChild = new Set<string>()
  const desc = `${child.name}(${fks.map((f) => f.childCol.name).join(', ')}) -> ${parent.name}(${fks.map((f) => f.parentCol.name).join(', ')})`

  for (const fk of fks) {
    if (seenParent.has(fk.parentCol.id)) {
      warnings.push({ message: `Skipped ambiguous FK ${desc}: duplicate target column "${fk.parentCol.name}".` })
      return null
    }
    if (seenChild.has(fk.childCol.id)) {
      warnings.push({ message: `Skipped ambiguous FK ${desc}: duplicate source column "${fk.childCol.name}".` })
      return null
    }
    seenParent.add(fk.parentCol.id)
    seenChild.add(fk.childCol.id)
  }

  if (fks.length === 1) {
    const pCol = fks[0].parentCol
    const validSingle = (pkCols.length === 1 && pkCols[0].id === pCol.id) || pCol.unique
    if (!validSingle) {
      const reason = pkIds.has(pCol.id) && pkCols.length > 1
        ? `part of composite PRIMARY KEY (${pkCols.map((c) => c.name).join(', ')}) and not unique alone`
        : 'neither PRIMARY KEY nor UNIQUE'
      warnings.push({ message: `Skipped FK ${desc}: referenced column "${parent.name}.${pCol.name}" is ${reason}.` })
      return null
    }
    return { child, parent, pairs: [{ childCol: fks[0].childCol, parentCol: pCol }] }
  }

  // Composite FK: must cover the parent's full composite primary key.
  const coversCompositePk = pkCols.length === fks.length && fks.every((f) => pkIds.has(f.parentCol.id))
  if (!coversCompositePk) {
    warnings.push({
      message: `Skipped composite FK ${desc}: referenced columns do not match a PRIMARY KEY on "${parent.name}".`,
    })
    return null
  }

  // Order pairs deterministically to match the parent table's PK column order.
  const pkOrder = new Map(pkCols.map((c, idx) => [c.id, idx]))
  const ordered = [...fks].sort((a, b) => (pkOrder.get(a.parentCol.id) ?? 0) - (pkOrder.get(b.parentCol.id) ?? 0))
  return { child, parent, pairs: ordered.map((f) => ({ childCol: f.childCol, parentCol: f.parentCol })) }
}

function groupFksIntoConstraints(fks: ResolvedFk[], warnings: Warning[]): FkConstraint[] {
  const buckets = new Map<string, ResolvedFk[]>()
  for (const fk of fks) {
    const key = `${fk.child.id}\0${fk.parent.id}`
    const list = buckets.get(key) ?? []
    list.push(fk)
    buckets.set(key, list)
  }

  const constraints: FkConstraint[] = []

  for (const bucket of buckets.values()) {
    const { child, parent } = bucket[0]
    const pkCols = parent.columns.filter((c) => c.pk)
    const pkIds = new Set(pkCols.map((c) => c.id))
    let remaining = [...bucket]

    // 1. Group by shared explicit groupIds (emitted by sqlToElements for composite FKs).
    const groupCounts = new Map<string, number>()
    for (const fk of remaining) {
      for (const gid of fk.arrow.groupIds) groupCounts.set(gid, (groupCounts.get(gid) ?? 0) + 1)
    }
    const groupedIds = new Map<string, ResolvedFk[]>()
    const afterGroupIds: ResolvedFk[] = []
    for (const fk of remaining) {
      const gid = [...fk.arrow.groupIds].reverse().find((g) => (groupCounts.get(g) ?? 0) > 1)
      if (gid) {
        const list = groupedIds.get(gid) ?? []
        list.push(fk)
        groupedIds.set(gid, list)
      } else {
        afterGroupIds.push(fk)
      }
    }
    for (const grp of groupedIds.values()) {
      const c = validateConstraint(child, parent, grp, warnings)
      if (c) constraints.push(c)
    }
    remaining = afterGroupIds

    // 2. Group remaining arrows by shared non-empty arrow label.
    const labelCounts = new Map<string, number>()
    for (const fk of remaining) {
      const label = fk.arrow.text.trim()
      if (label) labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1)
    }
    const byLabel = new Map<string, ResolvedFk[]>()
    const afterLabels: ResolvedFk[] = []
    for (const fk of remaining) {
      const label = fk.arrow.text.trim()
      if (label && (labelCounts.get(label) ?? 0) > 1) {
        const list = byLabel.get(label) ?? []
        list.push(fk)
        byLabel.set(label, list)
      } else {
        afterLabels.push(fk)
      }
    }
    for (const grp of byLabel.values()) {
      const c = validateConstraint(child, parent, grp, warnings)
      if (c) constraints.push(c)
    }
    remaining = afterLabels

    if (!remaining.length) continue

    // 3. Single-column parent PK (or no composite PK): treat each arrow independently.
    if (pkCols.length <= 1) {
      for (const fk of remaining) {
        const c = validateConstraint(child, parent, [fk], warnings)
        if (c) constraints.push(c)
      }
      continue
    }

    // 4. Parent has a composite PK: separate arrows targeting non-PK columns first.
    const compPool: ResolvedFk[] = []
    for (const fk of remaining) {
      if (!pkIds.has(fk.parentCol.id)) {
        const c = validateConstraint(child, parent, [fk], warnings)
        if (c) constraints.push(c)
      } else {
        compPool.push(fk)
      }
    }
    if (!compPool.length) continue

    const hitCounts = new Map<string, number>()
    for (const fk of compPool) hitCounts.set(fk.parentCol.id, (hitCounts.get(fk.parentCol.id) ?? 0) + 1)
    const allHitOnce = pkCols.every((c) => hitCounts.get(c.id) === 1) && compPool.length === pkCols.length

    if (allHitOnce) {
      const c = validateConstraint(child, parent, compPool, warnings)
      if (c) constraints.push(c)
      continue
    }

    // Try disambiguating multiple composite FKs by shared child-column stem (e.g. author_tenant_id + author_id).
    const byStem = new Map<string, ResolvedFk[]>()
    const unmatched: ResolvedFk[] = []
    for (const fk of compPool) {
      const stem = fkStem(fk.childCol.name, fk.parentCol.name)
      if (stem) {
        const list = byStem.get(stem) ?? []
        list.push(fk)
        byStem.set(stem, list)
      } else {
        unmatched.push(fk)
      }
    }
    for (const grp of byStem.values()) {
      if (grp.length === pkCols.length && pkCols.every((p) => grp.filter((f) => f.parentCol.id === p.id).length === 1)) {
        const c = validateConstraint(child, parent, grp, warnings)
        if (c) constraints.push(c)
      } else {
        unmatched.push(...grp)
      }
    }

    if (unmatched.length) {
      // Check if remaining unmatched arrows cleanly form one composite FK.
      const remHitOnce = pkCols.every((c) => unmatched.filter((f) => f.parentCol.id === c.id).length === 1) && unmatched.length === pkCols.length
      if (remHitOnce) {
        const c = validateConstraint(child, parent, unmatched, warnings)
        if (c) constraints.push(c)
      } else {
        for (const fk of unmatched) {
          if (fk.parentCol.unique) {
            const c = validateConstraint(child, parent, [fk], warnings)
            if (c) constraints.push(c)
          } else {
            warnings.push({
              message: `Skipped ambiguous/incomplete FK ${child.name}.${fk.childCol.name} -> ${parent.name}.${fk.parentCol.name} (parent has composite PRIMARY KEY ${pkCols.map((c) => c.name).join(', ')}).`,
            })
          }
        }
      }
    }
  }

  return constraints
}

/** Exports tables and FK arrows as Postgres DDL plus structured warnings for skipped invalid/ambiguous FKs. */
export function elementsToSqlWithWarnings(elements: readonly Element[]): SqlExportResult {
  const warnings: Warning[] = []
  const tables = elements.filter((e): e is TableElement => e.type === 'table')
  if (!tables.length) return { sql: '', warnings }

  const tablesById = new Map(tables.map((t) => [t.id, t]))
  const rawFks: ResolvedFk[] = []
  const seen = new Set<string>()

  for (const el of elements) {
    if (el.type !== 'arrow' && el.type !== 'line') continue
    const fk = resolveArrowFk(el, tablesById)
    if (!fk) continue
    const key = `${fk.child.id}:${fk.childCol.id}->${fk.parent.id}:${fk.parentCol.id}`
    if (seen.has(key)) continue
    seen.add(key)
    rawFks.push(fk)
  }

  const constraints = groupFksIntoConstraints(rawFks, warnings)

  // Topological sort (Kahn's algorithm): parent tables before child tables.
  const deps = new Map<string, Set<string>>()
  for (const t of tables) deps.set(t.id, new Set())
  for (const fk of constraints) {
    if (fk.child.id === fk.parent.id) continue
    deps.get(fk.child.id)!.add(fk.parent.id)
  }

  const ordered: TableElement[] = []
  const remaining = new Set(tables.map((t) => t.id))

  while (remaining.size > 0) {
    const ready = tables.filter((t) => remaining.has(t.id) && [...deps.get(t.id)!].every((d) => !remaining.has(d)))
    if (ready.length > 0) {
      ready.sort((a, b) => a.name.localeCompare(b.name))
      for (const t of ready) {
        ordered.push(t)
        remaining.delete(t.id)
      }
    } else {
      const next = [...remaining]
        .map((id) => tablesById.get(id)!)
        .sort((a, b) => {
          const da = [...deps.get(a.id)!].filter((d) => remaining.has(d)).length
          const db = [...deps.get(b.id)!].filter((d) => remaining.has(d)).length
          return da - db || a.name.localeCompare(b.name)
        })[0]
      ordered.push(next)
      remaining.delete(next.id)
    }
  }

  const emitted = new Set<string>()
  const blocks: string[] = []
  const deferredAlters: string[] = []
  const usedConstraintNames = new Set<string>()

  const singleByChildCol = new Map<string, FkConstraint[]>()
  const compositeByChild = new Map<string, FkConstraint[]>()
  for (const c of constraints) {
    if (c.pairs.length === 1) {
      const k = `${c.child.id}:${c.pairs[0].childCol.id}`
      const list = singleByChildCol.get(k) ?? []
      list.push(c)
      singleByChildCol.set(k, list)
    } else {
      const list = compositeByChild.get(c.child.id) ?? []
      list.push(c)
      compositeByChild.set(c.child.id, list)
    }
  }

  const uniqueConstraintName = (base: string) => {
    const clean = base.replace(/[^A-Za-z0-9_]/g, '_')
    let candidate = clean
    let n = 2
    while (usedConstraintNames.has(candidate)) candidate = `${clean}_${n++}`
    usedConstraintNames.add(candidate)
    return candidate
  }

  for (const t of ordered) {
    const pkCols = t.columns.filter((c) => c.pk)
    const compositePk = pkCols.length > 1
    const lines: string[] = []

    for (const col of t.columns) {
      const parts = [quoteIdent(col.name), col.dataType || 'text']
      if (!compositePk && col.pk) parts.push('PRIMARY KEY')
      if (!col.nullable && (compositePk || !col.pk)) parts.push('NOT NULL')
      if (col.unique && !col.pk) parts.push('UNIQUE')

      const colFks = singleByChildCol.get(`${t.id}:${col.id}`) ?? []
      for (const fk of colFks) {
        const parentCol = fk.pairs[0].parentCol
        if (emitted.has(fk.parent.id) && fk.parent.id !== t.id) {
          parts.push(`REFERENCES ${quoteIdent(fk.parent.name)} (${quoteIdent(parentCol.name)})`)
        } else {
          const cName = uniqueConstraintName(`fk_${t.name}_${col.name}`)
          deferredAlters.push(
            `ALTER TABLE ${quoteIdent(t.name)} ADD CONSTRAINT ${quoteIdent(cName)} FOREIGN KEY (${quoteIdent(col.name)}) REFERENCES ${quoteIdent(fk.parent.name)} (${quoteIdent(parentCol.name)});`,
          )
        }
      }
      lines.push(`  ${parts.join(' ')}`)
    }

    if (compositePk) {
      lines.push(`  PRIMARY KEY (${pkCols.map((c) => quoteIdent(c.name)).join(', ')})`)
    }

    for (const fk of compositeByChild.get(t.id) ?? []) {
      const srcColsSql = fk.pairs.map((p) => quoteIdent(p.childCol.name)).join(', ')
      const dstColsSql = fk.pairs.map((p) => quoteIdent(p.parentCol.name)).join(', ')
      if (emitted.has(fk.parent.id) && fk.parent.id !== t.id) {
        lines.push(`  FOREIGN KEY (${srcColsSql}) REFERENCES ${quoteIdent(fk.parent.name)} (${dstColsSql})`)
      } else {
        const cName = uniqueConstraintName(`fk_${t.name}_${fk.pairs.map((p) => p.childCol.name).join('_')}`)
        deferredAlters.push(
          `ALTER TABLE ${quoteIdent(t.name)} ADD CONSTRAINT ${quoteIdent(cName)} FOREIGN KEY (${srcColsSql}) REFERENCES ${quoteIdent(fk.parent.name)} (${dstColsSql});`,
        )
      }
    }

    blocks.push(`CREATE TABLE ${quoteIdent(t.name)} (\n${lines.join(',\n')}\n);`)
    emitted.add(t.id)
  }

  const warningLines = warnings.map((w) => `-- WARNING: ${w.message}`)
  const sql = [
    ...(warningLines.length ? [warningLines.join('\n')] : []),
    ...blocks,
    ...(deferredAlters.length ? [deferredAlters.join('\n')] : []),
  ].join('\n\n')
  return { sql, warnings }
}

/** Exports table elements and their bound FK arrows as Postgres DDL, ordering parents first and deferring cycles to ALTER TABLE. */
export function elementsToSql(elements: readonly Element[]): string {
  return elementsToSqlWithWarnings(elements).sql
}
