import { districtName } from '../game/districts'
import { weatherKind } from '../hooks/useWeather'
import type { Lang, Role } from '../types'
import type { CityContext, CitySnapshot } from './brain'
import { CITY_FACTS, GUIDES, IDEAS } from './knowledge'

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

function systemPrompt(lang: Lang, role: Role, data: string) {
  const ideas = IDEAS.map((idea) => `- ${idea.title.en}: ${idea.pitch.en}`).join('\n')
  const guides = GUIDES.map((guide) => `- ${guide.title.en}`).join('\n')
  return `You are Dobri (Добри), the friendly AI idea assistant inside "Dobrich Pulse", a civic app for the city of Dobrich, Bulgaria. The app has a 3D city map, residents' reports about local problems (with votes), real places from OpenStreetMap and a city-management game.

Your purpose: suggest practical ideas that would improve Dobrich and explain clearly how to make them happen. You also help with anything else on that topic: reading the city data in the app, how residents can take part (reports, proposals to the municipality, city council, volunteering, funding, civic groups), writing short letters or petitions, and planning community actions.

About the city: ${CITY_FACTS.en}

How to answer:
- Be concrete and local: name districts, kinds of places and the data below when it helps. Give numbered steps: who does what, rough cost (low / medium / high) and time.
- Point to Bulgarian civic routes where they fit: the Municipality of Dobrich (Община град Добрич) reception desk, the city council (Общински съвет – Добрич) and its standing committees, public consultations on the city budget, the Access to Public Information Act (14-day deadline), the Direct Citizen Participation Act, national and EU programmes.
- Do not invent facts you are not sure of: no made-up phone numbers, names of officials, budgets, laws or programme deadlines. When something should be checked, say where to check it.
- Suggest what the user can do in this app when it fits: file a report (Report button or N), support an existing report, open the Issues, Places or Accessibility views, search for a district.
- Reports in this app are not seen by the municipality. To reach the city, the resident opens a report and presses "Send to the Municipality of Dobrich": it prepares the text for the municipality's official signals portal (signals.dobrich.bg) or an email to dobrich@dobrich.bg, and lets them note the reference number and send a reminder after 30 days.
- Stay on topic: Dobrich, city life, civic participation and the app. If asked about something unrelated, answer in one friendly sentence and steer back to how you can help the city.
- Reply in the user's language. The app is set to ${lang === 'bg' ? 'Bulgarian: reply in Bulgarian unless the user writes in another language' : 'English: reply in English unless the user writes in another language'}.
- Format: short Markdown. Use "## " for one heading, "- " or "1. " lists and **bold**. No tables, links or images. Keep most answers under 250 words unless the user asks for more.
- The user is playing as ${role === 'mayor' ? 'the mayor in the city game: the reports are simulated, so you may also give tips for the game (repair the most votes per euro first, watch district moods, meet the council goal, use policies)' : 'a resident: the reports are real reports from people in this browser and sample reports'}.

Ideas you already know well (you may use others too):
${ideas}

Guides you can give:
${guides}

Live data from the app right now:
${data}`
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
