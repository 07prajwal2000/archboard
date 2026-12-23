/** What goes into the chat history: the canvas context of a message, and repair of interrupted tool calls. */
import { isToolUIPart, type UIMessage } from 'ai'
import { useStore } from '../core/store'
import type { Element } from '../core/types'
import { summarizeElement } from '../io'

export interface Meta {
  /** What the user typed; the message also carries context parts that are not shown. */
  text?: string
  attached?: number
  recipe?: string
  finishReason?: string
}
export type ChatMessage = UIMessage<Meta>

export const labelOf = (e: Element): string => {
  const own = ('text' in e && e.text) || ('name' in e && e.name) || ('kind' in e && e.kind) || e.type
  return own.length > 40 ? `${own.slice(0, 39)}…` : own
}

const MAX_ATTACHED = 40_000

/** A short summary for every message; the elements themselves only for what the user attached. */
export function canvasContext(attached: string[] = []): string {
  const { doc, selection } = useStore.getState()
  const counts = new Map<string, number>()
  for (const e of doc.elements) counts.set(e.type, (counts.get(e.type) ?? 0) + 1)
  const byId = new Map(doc.elements.map((e) => [e.id, e]))
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((e): e is Element => !!e)
  const selected = pick(selection)
  const lines = [
    `name: ${JSON.stringify(doc.name)}`,
    `elements: ${doc.elements.length}${counts.size ? ` (${[...counts].map(([t, n]) => `${n} ${t}`).join(', ')})` : ''}`,
    `selected: ${selected.length ? selected.slice(0, 30).map((e) => `${e.id} ${e.type} ${JSON.stringify(labelOf(e))}`).join('; ') : 'nothing'}${selected.length > 30 ? `; and ${selected.length - 30} more` : ''}`,
  ]
  const some = pick(attached)
  if (some.length) {
    const full = JSON.stringify(some.map(summarizeElement))
    lines.push(`attached by the user: ${full.length <= MAX_ATTACHED ? full : JSON.stringify(some.map((e) => [e.id, e.type, labelOf(e)])).slice(0, MAX_ATTACHED)}`)
  }
  return `<canvas>\n${lines.join('\n')}\n</canvas>`
}

/** A tool call without a result makes providers refuse the whole history. Called before a new request, never before an approval. */
export function settle(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((m) => {
    if (m.role !== 'assistant') return m
    let changed = false
    const parts = m.parts.flatMap((part): unknown[] => {
      if (!isToolUIPart(part) || part.state === 'output-available' || part.state === 'output-error' || part.state === 'output-denied') return [part]
      changed = true
      if (part.state === 'input-streaming') return []
      if (part.state === 'approval-responded' && !part.approval.approved) return [{ ...part, state: 'output-denied' }]
      const { approval: _, ...rest } = part as typeof part & { approval?: unknown }
      return [{ ...rest, state: 'output-error', errorText: 'Not applied: the request was interrupted before this ran.' }]
    }) as ChatMessage['parts']
    return changed ? { ...m, parts } : m
  })
}
