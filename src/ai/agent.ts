/** The agent for one request: instructions, tools, approval rule, step cap and cache markers. */
import { isStepCount, ToolLoopAgent, type LanguageModel, type LanguageModelUsage, type ModelMessage, type ToolSet } from 'ai'
import { DEFAULT_CONTEXT, type Connector } from './connectors'
import { SYSTEM_PROMPT } from './prompt'
import type { ExternalTool } from './mcp'
import { changesCanvas } from './tools'

export type Mode = 'ask' | 'auto'
export const MAX_STEPS = 25

/** In Ask mode: what changes the canvas, and every external tool its server does not mark as read-only. */
export const approvalFor = (name: string, mode: Mode, external?: Pick<ExternalTool, 'readOnly'>) =>
  mode === 'ask' && (external ? !external.readOnly : changesCanvas(name)) ? ('user-approval' as const) : undefined

export interface Caching {
  /** Claude needs to be told what to cache. */
  markers: boolean
  /** OpenAI routes requests with the same key to the same cache. */
  promptCacheKey?: string
}
export const cachingFor = (c: Pick<Connector, 'type'>, model: string, chatKey: string): Caching => ({
  markers: c.type === 'anthropic' || c.type === 'anthropic-compatible' || (c.type === 'openrouter' && model.startsWith('anthropic/')),
  promptCacheKey: c.type === 'openai' ? chatKey : undefined,
})

const MARK = { anthropic: { cacheControl: { type: 'ephemeral' } } }

/** One breakpoint on the last message. Earlier steps' markers come off: Claude allows only four. */
export function markLast(messages: ModelMessage[]): ModelMessage[] {
  return messages.map((m, i) => {
    const { anthropic, ...others } = m.providerOptions ?? {}
    const { cacheControl: _, ...own } = anthropic ?? {}
    const options = { ...others, ...(Object.keys(own).length && { anthropic: own }) }
    return { ...m, providerOptions: i === messages.length - 1 ? { ...options, anthropic: { ...own, ...MARK.anthropic } } : options }
  }) as ModelMessage[]
}

/** Instructions and built-in tool schemas, roughly, in tokens. */
const OVERHEAD = 6000
const tokens = (m: ModelMessage) => JSON.stringify(m).length / 4

/**
 * Leaves the oldest turns out once a request nears the window, keeping room for the reply.
 * Whole turns only, so no tool result loses its call, and never the current one.
 * ponytail: estimated at four characters a token; use the reported counts if that proves too loose.
 */
export function fit(messages: ModelMessage[], contextWindow: number, extra = 0): ModelMessage[] {
  const room = contextWindow * 0.8 - OVERHEAD - extra
  let size = 0, from = -1
  for (let i = messages.length - 1; i >= 0; i--) {
    size += tokens(messages[i])
    if (messages[i].role !== 'user') continue
    if (from >= 0 && size > room) break
    from = i
  }
  return from > 0 ? messages.slice(from) : messages
}

export function buildAgent(o: {
  model: LanguageModel; tools: ToolSet; caching: Caching; mode: () => Mode; contextWindow?: number; onUsage?: (u: LanguageModelUsage) => void
  /** What is known of the tools that come from MCP servers, and the size of their schemas. */
  external?: Map<string, ExternalTool>; externalTokens?: number
}) {
  const { markers, promptCacheKey } = o.caching
  return new ToolLoopAgent({
    model: o.model,
    instructions: markers ? { role: 'system', content: SYSTEM_PROMPT, providerOptions: MARK } : SYSTEM_PROMPT,
    tools: o.tools,
    toolApproval: ({ toolCall }) => approvalFor(toolCall.toolName, o.mode(), o.external?.get(toolCall.toolName)),
    // In order, so that an arrow can point at what the call before it added.
    toolCallConcurrency: 1,
    stopWhen: isStepCount(MAX_STEPS),
    prepareStep: ({ messages }) => {
      const kept = fit(messages, o.contextWindow ?? DEFAULT_CONTEXT, o.externalTokens)
      return { messages: markers ? markLast(kept) : kept }
    },
    // Nothing kept at OpenAI, so the history works with any key or model.
    providerOptions: promptCacheKey ? { openai: { promptCacheKey, store: false } } : undefined,
    maxRetries: 1,
    onStepEnd: (step) => o.onUsage?.(step.usage),
    // The default prints the whole error to the console.
    onError: () => {},
  })
}
