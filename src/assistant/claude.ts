import { districtName } from '../game/districts'
import { weatherKind } from '../hooks/useWeather'
import type { CityContext, CitySnapshot } from './brain'
import { systemPrompt } from './prompt'

// Dobri online: the same assistant, answered by Claude. Optional: it runs only when the resident
// saves their own Anthropic API key in Dobri's settings. The key stays in this browser
// (localStorage) and goes only to api.anthropic.com. The SDK is loaded on the first question,
// so the app itself stays small.

const KEY_STORAGE = 'dobrich.assistant.apiKey'
const MODEL = 'claude-opus-5-5'

export function loadApiKey() {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? ''
  } catch {
    return ''
  }
}

export function saveApiKey(key: string) {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key)
    else localStorage.removeItem(KEY_STORAGE)
  } catch {
    // Storage blocked: the key works until the page is closed.
  }
}

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
}

export type ClaudeError = 'auth' | 'rate' | 'network' | 'refusal' | 'other'

export class AssistantError extends Error {
  reason: ClaudeError
  constructor(reason: ClaudeError) {
    super(reason)
    this.reason = reason
  }
}

/** The city data as plain text for the prompt. */
export function describeCity(ctx: CityContext, snap: CitySnapshot) {
  const lines = [
    `Reports: ${snap.open} waiting, ${snap.working} being repaired, ${snap.fixed} solved.`,
    `Waiting by category: ${snap.byCategory.map((row) => `${ctx.t(`cat_${row.category}`)} ${row.open} (${row.votes} votes)`).join('; ') || 'none'}.`,
    `Most supported waiting reports: ${snap.loudest.map((issue) => `${ctx.issueTitle(issue)} (${issue.votes} votes${issue.note ? `, "${issue.note.slice(0, 120)}"` : ''})`).join('; ') || 'none'}.`,
    `District mood (0–100, unhappiest first): ${snap.districts.map((row) => `${ctx.t(districtName(row.id))} ${row.mood}% (${row.open} waiting)`).join('; ')}.`,
    `Places in the app: ${Object.entries(snap.placesByKind).map(([kind, n]) => `${kind} ${n}`).join(', ')}. Wheelchair data known for ${snap.access.known} (${snap.access.yes} accessible, ${snap.access.limited} limited, ${snap.access.no} not accessible).`,
  ]
  if (ctx.weather) lines.push(`Weather now: ${Math.round(ctx.weather.temperature)} °C, ${weatherKind(ctx.weather.code)}, ${ctx.weather.isDay ? 'day' : 'night'}.`)
  return lines.join('\n')
}

/** Streams Claude's answer: onText gets the whole text so far. */
export async function askClaude(
  apiKey: string,
  history: ChatTurn[],
  ctx: CityContext,
  snap: CitySnapshot,
  onText: (text: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  // The key belongs to the resident and lives only in their browser, so a direct call is fine here.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
  // The last 12 turns are plenty for a chat about ideas and keep each request small.
  const messages = history.slice(-12).map((turn) => ({ role: turn.role, content: turn.text }))
  while (messages.length && messages[0].role !== 'user') messages.shift()
  try {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      // A chat reply: low effort answers quickly and is plenty for practical ideas.
      output_config: { effort: 'low' },
      // If a safety check declines, the API retries on a suitable fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: systemPrompt(ctx.lang, ctx.role, describeCity(ctx, snap)),
      messages,
    }, { signal })
    let text = ''
    stream.on('text', (delta) => {
      text += delta
      onText(text)
    })
    const final = await stream.finalMessage()
    if (final.stop_reason === 'refusal') throw new AssistantError('refusal')
    return text
  } catch (error) {
    if (error instanceof AssistantError) throw error
    if (error instanceof Anthropic.APIUserAbortError) throw error
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw new AssistantError('auth')
    if (error instanceof Anthropic.RateLimitError) throw new AssistantError('rate')
    if (error instanceof Anthropic.APIConnectionError) throw new AssistantError('network')
    throw new AssistantError('other')
  }
}
