import type { CityContext, CitySnapshot } from './brain'
import { AssistantError, describeCity, type ChatTurn } from './claude'

// The Site asks its configured providers. Their credentials remain on the server.

let available: Promise<boolean> | null = null

export function hostedAssistantAvailable() {
  available ??= fetch('/api/assistant/status', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : { gemini: false }))
    .then((data: { gemini?: boolean; openRouter?: boolean }) => Boolean(data.gemini || data.openRouter))
    .catch(() => false)
  return available
}

export async function askHostedAssistant(history: ChatTurn[], ctx: CityContext, snap: CitySnapshot, signal: AbortSignal): Promise<{ text: string; model?: string }> {
  let response: Response
  try {
    response = await fetch('/api/assistant/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: ctx.lang, role: ctx.role, history: history.slice(-12), city: describeCity(ctx, snap) }),
      signal,
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw new AssistantError('network')
  }
  const data = (await response.json().catch(() => ({}))) as { text?: string; model?: string; error?: string }
  if (response.ok && data.text) return { text: data.text, model: data.model }
  if (data.error === 'notConfigured') available = Promise.resolve(false)
  if (response.status === 429) throw new AssistantError('rate')
  if (data.error === 'refusal') throw new AssistantError('refusal')
  throw new AssistantError('other')
}
