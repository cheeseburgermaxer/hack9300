import type { TKey } from '../i18n'
import type { Lang } from '../types'

// "Voice of the city": short messages from (invented) residents about what the mayor does.
// They are stored as translation keys, like the news, so they switch language too.

export interface Voice {
  id: string
  key: TKey
  vars: Record<string, string | number>
  /** Index into NAMES */
  who: number
  tone: 'good' | 'bad' | 'neutral'
  week: number
  /** The report the message is about; its title fills {issue} */
  issueId?: string
}

export const MAX_VOICES = 30

/** Invented residents (not real people). */
export const NAMES: [bg: string, en: string][] = [
  ['Мария Д.', 'Maria D.'],
  ['Иван П.', 'Ivan P.'],
  ['Гергана С.', 'Gergana S.'],
  ['Стоян К.', 'Stoyan K.'],
  ['Елена Т.', 'Elena T.'],
  ['Николай В.', 'Nikolay V.'],
  ['Десислава Г.', 'Desislava G.'],
  ['Петър М.', 'Petar M.'],
  ['Радост Н.', 'Radost N.'],
  ['Георги Х.', 'Georgi H.'],
  ['Яна Б.', 'Yana B.'],
  ['Тодор Ж.', 'Todor Zh.'],
]

export const voiceName = (who: number, lang: Lang) => NAMES[((who % NAMES.length) + NAMES.length) % NAMES.length][lang === 'bg' ? 0 : 1]

const FLAVOR: TKey[] = ['voice_flavor1', 'voice_flavor2', 'voice_flavor3', 'voice_flavor4', 'voice_flavor5', 'voice_flavor6']

export function voice(
  key: TKey,
  tone: Voice['tone'],
  week: number,
  random: () => number,
  extra: { vars?: Voice['vars']; issueId?: string } = {},
): Voice {
  return {
    id: `v-${Date.now().toString(36)}-${Math.floor(random() * 1e9).toString(36)}`,
    key,
    vars: extra.vars ?? {},
    who: Math.floor(random() * NAMES.length),
    tone,
    week,
    issueId: extra.issueId,
  }
}

export interface WeekVoiceInput {
  week: number
  done: string[]
  created: string[]
  /** The open report with the most votes */
  loudest: { id: string; votes: number } | null
  approval: number
  budget: number
  taxesCut: boolean
}

/** Two or three messages about the week that just ended. */
export function weekVoices(input: WeekVoiceInput, random: () => number): Voice[] {
  const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)]
  const out: Voice[] = []
  const { week } = input
  if (input.done.length) out.push(voice('voice_thanks', 'good', week, random, { issueId: pick(input.done) }))
  if (input.loudest && input.loudest.votes >= 10) {
    out.push(voice('voice_complainVotes', 'bad', week, random, { issueId: input.loudest.id, vars: { votes: input.loudest.votes } }))
  } else if (input.created.length) {
    out.push(voice('voice_new', 'bad', week, random, { issueId: pick(input.created) }))
  }
  if (input.approval < 40) out.push(voice('voice_low', 'bad', week, random))
  else if (input.approval >= 70) out.push(voice('voice_high', 'good', week, random))
  else if (input.taxesCut && random() < 0.5) out.push(voice('voice_taxes', 'good', week, random))
  else if (input.budget < 800) out.push(voice('voice_broke', 'neutral', week, random))
  else out.push(voice(pick(FLAVOR), 'neutral', week, random))
  return out
}
