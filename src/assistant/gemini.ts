import type { CityContext, CitySnapshot } from './brain'
import { AssistantError, describeCity, type ChatTurn } from './claude'

// Dobri online without a personal key: the Site's server asks Gemini (worker/assistant.ts).
// The key stays on the server; when it is not set, Dobri answers offline.

let available: Promise<boolean> | null = null

/** Whether the Site has Gemini set up (asked once per page load). */
export function geminiAvailable() {
  available ??= fetch('/api/assistant/status', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : { gemini: false }))
    .then((data: { gemini?: boolean }) => Boolean(data.gemini))
    .catch(() => false)
  return available
}

export async function askGemini(history: ChatTurn[], ctx: CityContext, snap: CitySnapshot, signal: AbortSignal): Promise<string> {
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
  const data = (await response.json().catch(() => ({}))) as { text?: string; error?: string }
  if (response.ok && data.text) return data.text
  if (data.error === 'notConfigured') available = Promise.resolve(false)
  if (response.status === 429) throw new AssistantError('rate')
  if (data.error === 'refusal') throw new AssistantError('refusal')
  throw new AssistantError('other')
}
