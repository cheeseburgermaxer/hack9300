import { useEffect, useRef, useState } from 'react'
import { ACTION_IDS } from '../game/actions'
import { DISTRICT_ALIASES, DISTRICT_IDS, districtName, type DistrictId } from '../game/districts'
import { POLICY_IDS } from '../game/progress'
import type { TKey } from '../i18n'
import type { IssueCategory } from '../types'
import { api } from './client'
import type { CityView, MpAction } from './protocol'
import { useMpText } from './text'

// The voice mayor: hold the button and speak ("ремонтирай пътя в Дружба и приключи седмицата").
// The browser turns speech into text; a built-in parser finds the actions, and Gemini helps with
// free-form phrasing. Nothing runs until the mayor confirms the chips.

type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  start(): void
  stop(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}

const recognitionClass = () =>
  (window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }).SpeechRecognition
  ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognition }).webkitSpeechRecognition

const CATEGORY_WORDS: Record<IssueCategory, string[]> = {
  streetlight: ['осветлен', 'лампа', 'лампи', 'улично', 'street light', 'streetlight', 'lamp'],
  road: ['път', 'дупк', 'асфалт', 'настилк', 'улицата', 'road', 'pothole', 'asphalt'],
  trash: ['боклук', 'отпад', 'контейнер', 'смет', 'trash', 'garbage', 'waste', 'litter'],
  greenery: ['зелен', 'парк', 'дърв', 'трев', 'градинк', 'green', 'park', 'tree'],
  playground: ['площадк', 'люлк', 'детск', 'playground', 'swing'],
  water: ['вик', 'вода', 'шахт', 'канал', 'тръб', 'water', 'drain', 'sewer', 'pipe'],
  traffic: ['светофар', 'знак', 'пешеход', 'traffic', 'sign', 'crossing'],
  other: [],
}

/** Finds the actions in a spoken command, using the names the player sees. */
function parse(text: string, view: CityView, t: (k: TKey) => string): MpAction[] {
  const actions: MpAction[] = []
  for (const part of text.toLowerCase().split(/\s+(?:и|and|после|then)\s+|[,.;]/)) {
    const said = part.trim()
    if (!said) continue
    if (/приключи|край на седмицата|следващата седмица|нова седмица|end (the )?week|next week|finish the week/.test(said)) {
      actions.push({ type: 'advanceWeek' })
      continue
    }
    const choice = /(?:вариант|избери|избирам|option|choose|pick)\s+(а|a|б|b)\b/.exec(said)
    if (choice && view.game.pending) {
      actions.push({ type: 'eventChoice', choice: choice[1] === 'а' || choice[1] === 'a' ? 'a' : 'b' })
      continue
    }
    const policy = POLICY_IDS.find((id) => said.includes(t(`policy_${id}_name` as TKey).toLowerCase()))
    if (policy) {
      actions.push({ type: 'policy', policy })
      continue
    }
    const action = ACTION_IDS.find((id) => said.includes(t(`action_${id}_name` as TKey).toLowerCase()))
    if (action) {
      actions.push({ type: 'mayorAction', action })
      continue
    }
    if (/ремонт|поправ|оправ|repair|fix/.test(said)) {
      const category = (Object.keys(CATEGORY_WORDS) as IssueCategory[]).find((c) => CATEGORY_WORDS[c].some((w) => said.includes(w)))
      const district = DISTRICT_IDS.find((d) => [t(districtName(d)), ...DISTRICT_ALIASES[d as DistrictId]].some((name) => said.includes(name.toLowerCase())))
      const issue = view.issues
        .filter((i) => i.status === 'new' && (!category || i.category === category) && (!district || i.district === district))
        .sort((a, b) => b.votes - a.votes)[0]
      if (issue && (category || district)) actions.push({ type: 'repair', issueId: issue.id, urgent: /спешн|urgent/.test(said) })
    }
  }
  return actions.slice(0, 4)
}

export function VoiceCommand({ view, token, run }: { view: CityView; token: string; run: (action: MpAction) => Promise<Record<string, unknown> | null> }) {
  const { m, t, lang, issueTitle } = useMpText()
  const [listening, setListening] = useState(false)
  const [heard, setHeard] = useState('')
  const [proposals, setProposals] = useState<MpAction[]>([])
  const [note, setNote] = useState<string | null>(null)
  const recognition = useRef<Recognition | null>(null)
  const supported = typeof window !== 'undefined' && Boolean(recognitionClass())

  useEffect(() => () => recognition.current?.stop(), [])

  const understand = async (text: string) => {
    const local = parse(text, view, t)
    if (local.length) {
      setProposals(local)
      return
    }
    try {
      const r = await api<{ actions: MpAction[] }>('POST', '/api/mp/voice', { token, body: { text, lang } })
      setProposals(r.actions)
      if (!r.actions.length) setNote(m('voice_none'))
    } catch {
      setNote(m('voice_none'))
    }
  }

  const start = () => {
    const Rec = recognitionClass()
    if (!Rec) return
    const rec = new Rec()
    rec.lang = lang === 'bg' ? 'bg-BG' : 'en-GB'
    rec.interimResults = true
    rec.continuous = false
    let finalText = ''
    rec.onresult = (e) => {
      const parts = Array.from(e.results)
      setHeard(parts.map((r) => r[0].transcript).join(' '))
      finalText = parts.filter((r) => r.isFinal).map((r) => r[0].transcript).join(' ')
    }
    rec.onerror = (e) => setNote(e.error === 'not-allowed' ? m('voice_denied') : m('voice_none'))
    rec.onend = () => {
      setListening(false)
      if (finalText.trim()) void understand(finalText.trim())
    }
    setNote(null)
    setProposals([])
    setHeard('')
    recognition.current = rec
    setListening(true)
    rec.start()
  }

  const label = (a: MpAction) => {
    switch (a.type) {
      case 'repair': {
        const issue = view.issues.find((i) => i.id === a.issueId)
        return `🛠 ${issue ? issueTitle(issue as never) : a.issueId}${a.urgent ? ` · ${m('urgent')}` : ''}`
      }
      case 'policy': return `📜 ${t(`policy_${a.policy}_name` as TKey)}`
      case 'mayorAction': return `🤝 ${t(`action_${a.action}_name` as TKey)}`
      case 'eventChoice': return `⚖️ ${m('voice_choice', { c: a.choice.toUpperCase() })}`
      case 'advanceWeek': return `⏭ ${m('advance')}`
      default: return a.type
    }
  }

  const runAll = async () => {
    for (const action of proposals) {
      if (!(await run(action))) break
    }
    setProposals([])
    setHeard('')
  }

  if (!supported) return <p className="mp-note">🎙 {m('voice_unsupported')}</p>
  return (
    <div className="mp-voice">
      <button type="button" className={`mp-btn mp-voice-btn ${listening ? 'is-live' : ''}`} onClick={() => (listening ? recognition.current?.stop() : start())} aria-pressed={listening}>
        🎙 {listening ? m('voice_listening') : m('voice_speak')}
      </button>
      {heard && <q className="mp-quote">{heard}</q>}
      {proposals.length > 0 && (
        <div className="mp-voice-chips">
          {proposals.map((a, i) => (
            <button key={i} type="button" className="mp-chip mp-on" title={m('voice_remove')} onClick={() => setProposals((p) => p.filter((_, j) => j !== i))}>{label(a)} ✕</button>
          ))}
          <button type="button" className="mp-btn mp-primary" onClick={runAll}>{m('voice_confirm')}</button>
        </div>
      )}
      {note && <p className="mp-note">{note}</p>}
      <p className="mp-note">{m('voice_hint')}</p>
    </div>
  )
}
