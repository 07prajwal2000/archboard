/** A connector and a model id to an AI SDK model. Each provider package loads when its type is first used. */
import { generateText, type LanguageModel } from 'ai'
import { claudeHeaders, quietFetch, type Connector } from './connectors'

export async function createModel(c: Connector, model: string): Promise<LanguageModel> {
  const common = { apiKey: c.apiKey, fetch: quietFetch }
  switch (c.type) {
    case 'anthropic':
    case 'anthropic-compatible': {
      const { createAnthropic } = await import('@ai-sdk/anthropic')
      return createAnthropic({ ...common, apiKey: c.apiKey || 'none', baseURL: c.type === 'anthropic' ? undefined : c.baseURL, headers: claudeHeaders })(model)
    }
    case 'openai':
      return (await import('@ai-sdk/openai')).createOpenAI(common)(model)
    case 'google':
      return (await import('@ai-sdk/google')).createGoogle(common)(model)
    case 'openrouter':
      return (await import('@openrouter/ai-sdk-provider')).createOpenRouter(common).chat(model)
    case 'openai-compatible': {
      const { createOpenAICompatible } = await import('@ai-sdk/openai-compatible')
      return createOpenAICompatible({ name: 'compatible', baseURL: c.baseURL, apiKey: c.apiKey || undefined, includeUsage: true, fetch: quietFetch })(model)
    }
  }
}

/** One tiny real request. */
export async function testConnection(c: Connector, model: string): Promise<void> {
  await generateText({ model: await createModel(c, model), prompt: 'Reply with OK.', maxOutputTokens: 16, maxRetries: 0 })
}
