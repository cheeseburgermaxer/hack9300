import { useSyncExternalStore } from 'react'

// Reports in this app live only in the resident's browser, so nobody at the city hall sees them.
// This module turns a report into a ready official complaint (сигнал) for the Municipality of Dobrich
// and remembers, in this browser, which reports were sent and when, so the resident can follow up.

/**
 * Official channels of the Municipality of Dobrich (Община град Добрич).
 * Checked on 12 Dec 2026 at https://www.dobrich.bg/bg/kontakti and https://signals.dobrich.bg.
 */
export const MUNICIPALITY = {
  signalsPortal: 'https://signals.dobrich.bg',
  email: 'dobrich@dobrich.bg',
  contactsPage: 'https://www.dobrich.bg/bg/kontakti',
  checkedOn: '2026-12-12',
} as const

/** After this many days without a fix, the app suggests a reminder. */
export const FOLLOW_UP_DAYS = 30

export type SendChannel = 'portal' | 'email' | 'desk'
export const SEND_CHANNELS: SendChannel[] = ['portal', 'email', 'desk']

export interface SentRecord {
  /** ISO date the resident sent it */
  at: string
  channel: SendChannel
  /** The registration number the municipality gave (вх. №), if the resident wrote it down */
  ref?: string
  /** ISO date of the last reminder */
  remindedAt?: string
}

/** What the letter says about one report. Every text is already in Bulgarian. */
export interface SignalFacts {
  category: string
  lat: number
  lon: number
  /** "Детска площадка „Изгрев“", with its distance in metres */
  landmark?: { name: string; meters: number }
  /** Nearest known street address, e.g. "бул. Русия 59" */
  address?: string
  note?: string
  votes: number
  createdAt: string
  hasPhoto: boolean
  /** A link to the report that works for someone else, or null */
  reportUrl: string | null
}

export const REF_MAX = 40

function bgDate(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('bg-BG', { day: 'numeric', month: 'numeric', year: 'numeric' })
}

export function mapLink(lat: number, lon: number) {
  const la = lat.toFixed(5)
  const lo = lon.toFixed(5)
  return `https://www.openstreetmap.org/?mlat=${la}&mlon=${lo}#map=19/${la}/${lo}`
}

function placeLines(facts: SignalFacts) {
  const where = [
    facts.landmark && `близо до „${facts.landmark.name}“ (около ${facts.landmark.meters} м)`,
    facts.address && `около адрес ${facts.address}`,
  ].filter(Boolean).join(', ')
  return [
    `- Вид на проблема: ${facts.category}`,
    `- Място: гр. Добрич${where ? `, ${where}` : ''}`,
    `- Координати: ${facts.lat.toFixed(5)}, ${facts.lon.toFixed(5)} (${mapLink(facts.lat, facts.lon)})`,
  ]
}

const SIGNATURE = 'С уважение,\n[Име и фамилия]\n[Телефон и имейл за обратна връзка]'

/** The complaint, in Bulgarian as official letters are. The resident fills in the brackets. */
export function composeSignal(facts: SignalFacts) {
  const subject = `Сигнал: ${facts.category}${facts.landmark ? ` край „${facts.landmark.name}“` : ''}, гр. Добрич`
  const note = facts.note?.trim()
  const details = [
    ...placeLines(facts),
    note && `- Описание: ${note}`,
    `- Забелязан на: ${bgDate(facts.createdAt)}`,
    facts.votes > 1 && `- Подкрепа: ${facts.votes} гласа от жители в приложението „Твоят Добрич“`,
    facts.hasPhoto && '- Прилагам снимка на проблема.',
    facts.reportUrl && `- Сигналът онлайн: ${facts.reportUrl}`,
  ].filter(Boolean)
  const body = [
    'До Кмета на Община град Добрич',
    `Относно: ${subject}`,
    'Уважаеми дами и господа,',
    `Подавам сигнал за проблем в града:\n${details.join('\n')}`,
    'Моля, проверете проблема и предприемете мерки за отстраняването му. Моля да ми съобщите входящия номер на сигнала и какви действия ще бъдат предприети.',
    SIGNATURE,
  ].join('\n\n')
  return { subject, body }
}

/** A polite reminder for a report that is still not fixed. */
export function composeReminder(facts: SignalFacts, sent: SentRecord, today: Date) {
  const ref = sent.ref ? ` с вх. № ${sent.ref}` : ''
  const subject = `Напомняне за сигнал${ref} от ${bgDate(sent.at)}: ${facts.category}`
  const body = [
    'До Кмета на Община град Добрич',
    `Относно: ${subject}`,
    'Уважаеми дами и господа,',
    `На ${bgDate(sent.at)} подадох сигнал${ref} за следния проблем:\n${placeLines(facts).join('\n')}`,
    `Към ${bgDate(today.toISOString())} проблемът все още не е отстранен. Моля да ме информирате какви действия са предприети и в какъв срок ще бъде решен.`,
    SIGNATURE,
  ].join('\n\n')
  return { subject, body }
}

/** mailto: link with the subject and body filled in (RFC 6068 line breaks). */
export function mailtoUrl(to: string, subject: string, body: string) {
  const enc = (text: string) => encodeURIComponent(text.replace(/\r?\n/g, '\r\n'))
  return `mailto:${to}?subject=${enc(subject)}&body=${enc(body)}`
}

/** The report link, only when someone else can open it (not a localhost or home-network preview). */
export function publicReportUrl(href: string) {
  try {
    const url = new URL(href)
    const host = url.hostname
    const local = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host === '[::1]' ||
      /^(127|10)\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    return url.protocol === 'https:' && !local ? url.href : null
  } catch {
    return null
  }
}

/** Whole days since an ISO date. */
export function daysSinceIso(iso: string, now: Date) {
  const time = Date.parse(iso)
  return Number.isFinite(time) ? Math.max(0, Math.floor((now.getTime() - time) / 86_400_000)) : 0
}

/** A reminder is due a month after the report (or the last reminder) went to the city. */
export function followUpDue(record: SentRecord, now: Date) {
  return daysSinceIso(record.remindedAt ?? record.at, now) >= FOLLOW_UP_DAYS
}

// ---- Which reports were sent: kept in this browser ----

const KEY = 'dobrich.sentToCity.v1'
type SentMap = Record<string, SentRecord>

function isRecord(value: unknown): value is SentRecord {
  if (!value || typeof value !== 'object') return false
  const r = value as Partial<SentRecord>
  return typeof r.at === 'string' && Number.isFinite(Date.parse(r.at)) &&
    typeof r.channel === 'string' && SEND_CHANNELS.includes(r.channel) &&
    (r.ref === undefined || (typeof r.ref === 'string' && r.ref.length <= REF_MAX)) &&
    (r.remindedAt === undefined || (typeof r.remindedAt === 'string' && Number.isFinite(Date.parse(r.remindedAt))))
}

function load(): SentMap {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, record]) => isRecord(record))) as SentMap
  } catch {
    return {}
  }
}

let state: SentMap = load()
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === null) {
      state = load()
      emit()
    }
  })
}

/** Throws if the browser refuses to save; the previous marks stay as they were. */
function save(next: SentMap) {
  localStorage.setItem(KEY, JSON.stringify(next))
  state = next
  emit()
}

export const sentToCity = {
  all: () => state,
  get: (id: string): SentRecord | undefined => (Object.hasOwn(state, id) ? state[id] : undefined),
  mark(id: string, channel: SendChannel, ref: string | undefined, now = new Date()) {
    const clean = ref?.trim().slice(0, REF_MAX)
    save({ ...state, [id]: { at: now.toISOString(), channel, ...(clean ? { ref: clean } : {}) } })
  },
  markReminder(id: string, now = new Date()) {
    const record = sentToCity.get(id)
    if (record) save({ ...state, [id]: { ...record, remindedAt: now.toISOString() } })
  },
  clear(id: string) {
    if (!sentToCity.get(id)) return
    const next = { ...state }
    delete next[id]
    save(next)
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
}

/** React hook: the send record of one report, re-rendering when it changes. */
export function useSentRecord(id: string) {
  return useSyncExternalStore(sentToCity.subscribe, () => sentToCity.get(id))
}

/** React hook: how many reports this resident sent to the city. */
export function useSentCount() {
  return useSyncExternalStore(sentToCity.subscribe, () => Object.keys(state).length)
}
