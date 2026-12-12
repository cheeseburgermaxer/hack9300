import type { D1Database } from './store'

export type DobriProvider = 'auto' | 'haiku' | 'deepseek'

const HAIKU = 'anthropic/claude-haiku-4.5'
const DEEPSEEK = 'deepseek/deepseek-v4.1-flash-1017'

export async function dobriProvider(db: D1Database): Promise<DobriProvider> {
  const row = await db.prepare('SELECT provider FROM dobri_settings WHERE id = 1').first<{ provider: DobriProvider }>()
  return row?.provider ?? 'auto'
}

export async function openRouterChat(
  key: string,
  provider: DobriProvider,
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[],
  timeoutMs: number,
): Promise<{ model: string; text: string } | { error: 'rateLimited' | 'refusal' | 'upstream' }> {
  const models = provider === 'haiku' ? [HAIKU, DEEPSEEK] : [DEEPSEEK, HAIKU]
  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ models, messages, max_tokens: 650 }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) {
      console.warn('dobri openrouter http', response.status)
      return { error: response.status === 429 ? 'rateLimited' : 'upstream' }
    }
    const reply = await response.json() as { model?: string; choices?: { finish_reason?: string; message?: { content?: string } }[] }
    const choice = reply.choices?.[0]
    if (choice?.finish_reason === 'content_filter') return { error: 'refusal' }
    const text = choice?.message?.content?.trim()
    if (text && typeof reply.model === 'string' && models.includes(reply.model)) return { model: reply.model, text }
  } catch (error) {
    console.warn('dobri openrouter request failed', error instanceof Error ? error.name : 'Error')
  }
  return { error: 'upstream' }
}
