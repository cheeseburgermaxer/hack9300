import type { D1Database, Env } from './store'

const DEFAULT_MODEL = 'gemini-flash-latest'
const FALLBACK_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite']
const modelId = /^gemini-[a-z0-9][a-z0-9.-]{0,71}$/
const preferredFallback = new WeakMap<D1Database, { primary: string; model: string; until: number }>()

export function parseGeminiModel(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const model = value.trim().replace(/^models\//, '')
  return model === '' || modelId.test(model) ? model : null
}

export async function geminiModels(env: Env, db: D1Database): Promise<{ override: string; models: string[] }> {
  const row = await db.prepare('SELECT model FROM gemini_settings WHERE id = 1').first<{ model: string }>()
  const override = row?.model ?? ''
  const primary = override || parseGeminiModel(env.GEMINI_MODEL) || DEFAULT_MODEL
  return { override, models: [...new Set([primary, ...FALLBACK_MODELS])] }
}

type GeminiResult = { model: string; text: string } | { error: 'rateLimited' | 'refusal' | 'upstream' }
type GeminiResponse = {
  promptFeedback?: { blockReason?: string }
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]
}

export async function generateGemini(env: Env, db: D1Database, input: object | ((model: string) => object), timeoutMs: number): Promise<GeminiResult> {
  const { models } = await geminiModels(env, db)
  const [primary] = models
  const recent = preferredFallback.get(db)
  const order = recent?.primary === primary && recent.until > Date.now() && models.includes(recent.model)
    ? [recent.model, ...models.filter((model) => model !== recent.model)]
    : models
  const deadline = Date.now() + timeoutMs
  let limited = false
  for (const [index, model] of order.entries()) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) break
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
        body: JSON.stringify(typeof input === 'function' ? input(model) : input),
        signal: AbortSignal.timeout(Math.ceil(remaining / (order.length - index))),
      })
      if (!response.ok) {
        console.warn('gemini http', model, response.status)
        if (response.status === 429) limited = true
        if ([404, 408, 429].includes(response.status) || response.status >= 500) continue
        return { error: 'upstream' }
      }
      const payload = await response.json() as GeminiResponse
      const candidate = payload.candidates?.[0]
      if (payload.promptFeedback?.blockReason || candidate?.finishReason === 'SAFETY') return { error: 'refusal' }
      const text = candidate?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? '').join('').trim()
      if (text) {
        if (model === primary) preferredFallback.delete(db)
        else if (index > 0) preferredFallback.set(db, { primary, model, until: Date.now() + 60_000 })
        return { model, text }
      }
    } catch (err) {
      console.warn('gemini request failed', model, err instanceof Error ? err.name : 'Error')
    }
  }
  return { error: limited ? 'rateLimited' : 'upstream' }
}
