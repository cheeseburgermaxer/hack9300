import {
  Accessibility, Baby, Bus, Check, Copy, KeyRound, Landmark, Lightbulb, MapPin, Megaphone, Recycle, RotateCcw,
  SendHorizontal, Settings, Sparkles, Square, Trees, Vote, X, type LucideIcon,
} from 'lucide-react'
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { Weather } from '../hooks/useWeather'
import { useLang, type TKey } from '../i18n'
import type { InfoView, Issue, IssueCategory, Place, Role } from '../types'
import type { DistrictId } from '../game/districts'
import { answer, snapshotOf, starterQuestions, TOPICS, type AssistantAction, type CityContext } from './brain'
import { AssistantError, askClaude, loadApiKey, saveApiKey, type ChatTurn } from './claude'
import { askHostedAssistant, hostedAssistantAvailable } from './gemini'
import './assistant.css'

interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  actions?: AssistantAction[]
  followUps?: string[]
  /** A notice above the answer, e.g. "Claude is unreachable, here is an offline answer" */
  notice?: TKey
  pending?: boolean
}

interface Memory {
  lastIdeaId?: string
  seen: string[]
}

const CHAT_KEY = 'dobrich.assistant.chat'
const MAX_SAVED = 40

const TOPIC_ICONS: Record<(typeof TOPICS)[number]['icon'], LucideIcon> = {
  trees: Trees, bike: Bus, lightbulb: Lightbulb, recycle: Recycle, baby: Baby, accessibility: Accessibility, landmark: Landmark, vote: Vote,
}

function loadChat(): { messages: Message[]; memory: Memory } {
  try {
    const saved = JSON.parse(localStorage.getItem(CHAT_KEY) ?? 'null') as { messages?: Message[]; memory?: Memory } | null
    if (saved && Array.isArray(saved.messages)) {
      return {
        messages: saved.messages.filter((m) => !m.pending && typeof m.text === 'string'),
        memory: { lastIdeaId: saved.memory?.lastIdeaId, seen: Array.isArray(saved.memory?.seen) ? saved.memory.seen : [] },
      }
    }
  } catch {
    // A broken or blocked save: start a fresh chat.
  }
  return { messages: [], memory: { seen: [] } }
}

function saveChat(messages: Message[], memory: Memory) {
  try {
    localStorage.setItem(CHAT_KEY, JSON.stringify({ messages: messages.filter((m) => !m.pending).slice(-MAX_SAVED), memory }))
  } catch {
    // Not saved: the chat still works for this visit.
  }
}

let nextId = 0
const newId = () => `${Date.now().toString(36)}-${(nextId++).toString(36)}`

interface Props {
  issues: Issue[]
  places: Place[]
  weather: Weather | null
  role: Role
  onClose: () => void
  onPickIssue: (issue: Issue) => void
  onPickDistrict: (district: DistrictId) => void
  onReport: (category: IssueCategory) => void
  onView: (view: InfoView) => void
}

/** Dobri: a chat that suggests ideas for Dobrich and explains how to make them happen. */
export function AssistantDialog({ issues, places, weather, role, onClose, onPickIssue, onPickDistrict, onReport, onView }: Props) {
  const { t, lang, issueTitle } = useLang()
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const [initial] = useState(loadChat)
  const [messages, setMessages] = useState<Message[]>(initial.messages)
  const [memory, setMemory] = useState<Memory>(initial.memory)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [apiKey, setApiKey] = useState(loadApiKey)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [keyDraft, setKeyDraft] = useState('')
  const [keyNotice, setKeyNotice] = useState<TKey | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  // A personal Claude key takes precedence over the Site's providers.
  const [hosted, setHosted] = useState(false)
  const [hostedModel, setHostedModel] = useState<string>()
  useEffect(() => {
    let active = true
    void hostedAssistantAvailable().then((on) => { if (active) setHosted(on) })
    return () => { active = false }
  }, [])
  const mode: 'claude' | 'hosted' | 'offline' = apiKey ? 'claude' : hosted ? 'hosted' : 'offline'
  const hostedLabel = hostedModel?.startsWith('deepseek/') ? 'DeepSeek'
    : hostedModel?.startsWith('anthropic/') ? 'Claude Haiku'
      : hostedModel?.startsWith('gemini-') ? 'Gemini' : t('assistantModeGemini')
  const online = mode !== 'offline'

  useLayoutEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => saveChat(messages, memory), [messages, memory])

  useEffect(() => {
    const log = logRef.current
    if (log) log.scrollTop = log.scrollHeight
  }, [messages])

  // Stop a running answer when the dialog closes.
  useEffect(() => () => abort.current?.abort(), [])

  const ctx: CityContext = { issues, places, weather, role, lang, t, issueTitle }

  const update = (id: string, change: Partial<Message>) =>
    setMessages((list) => list.map((m) => (m.id === id ? { ...m, ...change } : m)))

  const send = async (raw: string) => {
    const question = raw.trim().slice(0, 1000)
    if (!question || busy) return
    setDraft('')
    const user: Message = { id: newId(), role: 'user', text: question }
    const reply = answer(question, ctx, memory.lastIdeaId, memory.seen)
    const replyId = newId()
    const history: ChatTurn[] = [...messages, user].filter((m) => m.text).map((m) => ({ role: m.role, text: m.text }))
    setMessages((list) => [...list, user, { id: replyId, role: 'assistant', text: '', pending: true }])
    setMemory((m) => ({
      lastIdeaId: reply.ideaId ?? m.lastIdeaId,
      seen: reply.ideaId && !m.seen.includes(reply.ideaId) ? [...m.seen, reply.ideaId].slice(-20) : m.seen,
    }))
    setBusy(true)
    const offline = { text: reply.text, actions: reply.actions, followUps: reply.followUps, pending: false }
    try {
      if (!online) {
        // A short pause, so the answer reads as a reply and not as a page swap.
        await new Promise((resolve) => setTimeout(resolve, 380))
        update(replyId, offline)
        return
      }
      const controller = new AbortController()
      abort.current = controller
      try {
        const replyFromProvider = mode === 'claude'
          ? { text: await askClaude(apiKey, history, ctx, snapshotOf(issues, places), (partial) => update(replyId, { text: partial }), controller.signal), model: undefined }
          : await askHostedAssistant(history, ctx, snapshotOf(issues, places), controller.signal)
        if (mode === 'hosted') setHostedModel(replyFromProvider.model)
        const { text } = replyFromProvider
        update(replyId, { text, actions: reply.actions, followUps: reply.followUps, pending: false })
      } catch (error) {
        if (controller.signal.aborted) {
          setMessages((list) => list.map((m) => (m.id === replyId ? { ...m, pending: false, text: m.text || '…' } : m)))
          return
        }
        const reason = error instanceof AssistantError ? error.reason : 'other'
        if (mode === 'hosted') {
          update(replyId, { ...offline, notice: `assistantGeminiErr_${reason === 'auth' ? 'other' : reason}` as TKey })
          setHostedModel(undefined)
          void hostedAssistantAvailable().then(setHosted)
        } else update(replyId, { ...offline, notice: `assistantErr_${reason}` as TKey })
      }
    } finally {
      abort.current = null
      setBusy(false)
      inputRef.current?.focus({ preventScroll: true })
    }
  }

  const runAction = (action: AssistantAction) => {
    if (action.kind === 'issue') {
      const issue = issues.find((item) => item.id === action.id)
      if (!issue) return
      onPickIssue(issue)
    } else if (action.kind === 'district') onPickDistrict(action.id)
    else if (action.kind === 'report') onReport(action.category)
    else onView(action.view)
    onClose()
  }

  const copy = async (message: Message) => {
    try {
      await navigator.clipboard.writeText(message.text)
      setCopied(message.id)
      setTimeout(() => setCopied((id) => (id === message.id ? null : id)), 1800)
    } catch {
      // Clipboard blocked: the text can still be selected by hand.
    }
  }

  const clear = () => {
    abort.current?.abort()
    setMessages([])
    setMemory({ seen: [] })
    inputRef.current?.focus({ preventScroll: true })
  }

  const saveKey = (key: string) => {
    saveApiKey(key)
    setApiKey(key)
    setKeyDraft('')
    setKeyNotice(key ? 'assistantKeySaved' : 'assistantKeyRemoved')
  }

  const trapFocus = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (settingsOpen) setSettingsOpen(false)
      else onClose()
      return
    }
    if (e.key !== 'Tab' || !dialogRef.current) return
    const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, input, [tabindex="0"]')]
    if (!focusable.length) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant' && !m.pending)
  const chips = busy ? [] : lastAssistant?.followUps?.length ? lastAssistant.followUps : messages.length ? [] : starterQuestions(lang)

  return (
    <div className="news-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={dialogRef} className="panel assistant-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={trapFocus}>
        <header className="panel-header assistant-header">
          <span className="assistant-avatar" aria-hidden><Sparkles size={17} /></span>
          <div className="assistant-heading">
            <h2 id={titleId}>{t('assistantName')}</h2>
            <span>{t('assistantSubtitle')}</span>
          </div>
          <span className={`assistant-mode ${online ? 'is-online' : ''}`} title={t(mode === 'claude' ? 'assistantModeClaudeHint' : mode === 'hosted' ? 'assistantModeGeminiHint' : 'assistantModeOfflineHint')}>
            <i aria-hidden /> {mode === 'hosted' ? hostedLabel : t(mode === 'claude' ? 'assistantModeClaude' : 'assistantModeOffline')}
          </span>
          <button type="button" className="icon-btn" onClick={clear} disabled={!messages.length} aria-label={t('assistantClear')} title={t('assistantClear')}>
            <RotateCcw size={16} aria-hidden />
          </button>
          <button type="button" className="icon-btn" onClick={() => { setSettingsOpen((open) => !open); setKeyNotice(null) }} aria-expanded={settingsOpen} aria-label={t('assistantSettings')} title={t('assistantSettings')}>
            <Settings size={16} aria-hidden />
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('close')} title={t('close')}>
            <X size={16} aria-hidden />
          </button>
        </header>

        {settingsOpen && (
          <section className="assistant-settings">
            <h3><KeyRound size={14} aria-hidden /> {t('assistantKeyTitle')}</h3>
            <p>{t('assistantKeyHelp')}</p>
            <p className="assistant-fine">{t('assistantKeyPrivacy')}</p>
            {apiKey ? (
              <div className="assistant-key-row">
                <code>{`${apiKey.slice(0, 10)}…${apiKey.slice(-4)}`}</code>
                <button type="button" className="btn btn-small" onClick={() => saveKey('')}>{t('assistantKeyRemove')}</button>
              </div>
            ) : (
              <form className="assistant-key-row" onSubmit={(e) => { e.preventDefault(); if (keyDraft.trim()) saveKey(keyDraft.trim()) }}>
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sk-ant-…"
                  aria-label={t('assistantKeyLabel')}
                  value={keyDraft}
                  onChange={(e) => setKeyDraft(e.target.value)}
                />
                <button type="submit" className="btn btn-small btn-primary" disabled={!keyDraft.trim()}>{t('assistantKeySave')}</button>
              </form>
            )}
            {keyNotice && <p className="assistant-fine" role="status">{t(keyNotice)}</p>}
          </section>
        )}

        <div ref={logRef} className="assistant-log" role="log" aria-live="polite" aria-busy={busy}>
          {!messages.length && (
            <div className="assistant-welcome">
              <p className="assistant-bubble assistant-bubble-bot">{t('assistantWelcome')}</p>
              <h3>{t('assistantTopics')}</h3>
              <div className="assistant-topics">
                {TOPICS.map((topic) => {
                  const Icon = TOPIC_ICONS[topic.icon]
                  return (
                    <button key={topic.id} type="button" className="assistant-topic" onClick={() => void send(topic.question[lang])}>
                      <Icon size={18} aria-hidden />
                      <span>{topic.label[lang]}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          {messages.map((m) => m.role === 'user' ? (
            <div key={m.id} className="assistant-row is-user">
              <p className="assistant-bubble assistant-bubble-user"><span className="sr-only">{t('assistantYou')}: </span>{m.text}</p>
            </div>
          ) : (
            <div key={m.id} className="assistant-row">
              <span className="assistant-mini" aria-hidden><Sparkles size={12} /></span>
              <div className="assistant-bubble assistant-bubble-bot">
                {m.notice && <p className="assistant-notice">{t(m.notice)}</p>}
                {m.text ? <Markdown text={m.text} /> : <p className="assistant-typing">{t('assistantThinking')}<i /><i /><i /></p>}
                {m.pending && m.text && <span className="assistant-caret" aria-hidden />}
                {!m.pending && Boolean(m.actions?.length) && (
                  <div className="assistant-actions" aria-label={t('assistantActions')} role="group">
                    {m.actions!.map((action, i) => (
                      <button key={i} type="button" className="assistant-action" onClick={() => runAction(action)}>
                        {action.kind === 'report' ? <Megaphone size={13} aria-hidden /> : <MapPin size={13} aria-hidden />}
                        <span>{action.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                {!m.pending && m.text && (
                  <button type="button" className="assistant-copy" onClick={() => void copy(m)} aria-label={t('assistantCopy')} title={t('assistantCopy')}>
                    {copied === m.id ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
                    {copied === m.id && <span>{t('assistantCopied')}</span>}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {chips.length > 0 && (
          <div className="assistant-chips">
            {chips.map((chip) => (
              <button key={chip} type="button" className="assistant-chip" onClick={() => void send(chip)}>{chip}</button>
            ))}
          </div>
        )}

        <form className="assistant-input" onSubmit={(e) => { e.preventDefault(); void send(draft) }}>
          <textarea
            ref={inputRef}
            rows={1}
            maxLength={1000}
            value={draft}
            placeholder={t('assistantPlaceholder')}
            aria-label={t('assistantPlaceholder')}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send(draft)
              }
            }}
          />
          {busy && online ? (
            <button type="button" className="assistant-send" onClick={() => abort.current?.abort()} aria-label={t('assistantStop')} title={t('assistantStop')}>
              <Square size={15} aria-hidden />
            </button>
          ) : (
            <button type="submit" className="assistant-send" disabled={busy || !draft.trim()} aria-label={t('assistantSend')} title={t('assistantSend')}>
              <SendHorizontal size={17} aria-hidden />
            </button>
          )}
        </form>
        <p className="assistant-disclaimer">{t('assistantDisclaimer')}</p>
      </div>
    </div>
  )
}

// ---------- A small, safe Markdown reader: ## headings, lists, **bold**, *italic*, --- ----------

function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  const lines = text.replace(/\r/g, '').split('\n')
  let i = 0
  while (i < lines.length) {
    const line = lines[i].trim()
    if (!line) {
      i++
      continue
    }
    const heading = /^#{1,4}\s+(.*)$/.exec(line)
    if (heading) {
      blocks.push(<h4 key={i}>{inline(heading[1])}</h4>)
      i++
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      blocks.push(<hr key={i} />)
      i++
    } else if (/^[-*•]\s+/.test(line) || /^\d+[.)]\s+/.test(line)) {
      const ordered = /^\d/.test(line)
      const pattern = ordered ? /^\d+[.)]\s+/ : /^[-*•]\s+/
      const items: string[] = []
      const start = i
      while (i < lines.length && pattern.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(pattern, ''))
        i++
      }
      const Tag = ordered ? 'ol' : 'ul'
      blocks.push(<Tag key={start}>{items.map((item, n) => <li key={n}>{inline(item)}</li>)}</Tag>)
    } else {
      const start = i
      const para: string[] = []
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|[-*•]\s|\d+[.)]\s|-{3,}$)/.test(lines[i].trim())) {
        para.push(lines[i].trim())
        i++
      }
      blocks.push(<p key={start}>{para.map((part, n) => <Fragment key={n}>{n > 0 && <br />}{inline(part)}</Fragment>)}</p>)
    }
  }
  return <div className="assistant-md">{blocks}</div>
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>
    return part
  })
}
