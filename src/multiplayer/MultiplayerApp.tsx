import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ACTION_IDS, ACTIONS, actionProblem } from '../game/actions'
import { DISTRICT_IDS, districtName } from '../game/districts'
import { euro, eventNews, eventOptions, repairPrice } from '../game/mayor'
import { POLICY_IDS, policyLevel, policySlots, urgentUnlocked } from '../game/progress'
import type { TKey } from '../i18n'
import type { Issue, IssueCategory } from '../types'
import { ApiError, joinCity, leaveToMenu, useChat, loadIdentity, requestBriefing, requestReport, saveIdentity, useCity, type Identity } from './client'
import { ReportCard } from '../report/CityReport'
import type { Briefing, CityView, MpAction, Paper, PublicIssue, SurveyAnswers, SurveyView } from './protocol'
import { useMpText } from './text'
import { setMusicScene, startGameMusic } from '../game/musicPlayer'
import { useDevMode } from '../dev/devMode'
import { DevPanel } from '../dev/DevPanel'
import { Qr, joinUrl } from './Qr'
import { Newspaper } from './Newspaper'
import { VoiceCommand } from './Voice'
import { useCinemaPlans } from './cinema'
import { emitCinema } from '../cinema/cues'
import type { CinematicPlan } from './Cinematic'
import { BADGE_ICONS, BUDGET_AREAS, DEBATE_WEEKS, debatePrice, type BudgetArea } from './rules'
import './mp.css'

const MpMap = lazy(() => import('./MpMap'))

const CATEGORIES: IssueCategory[] = ['streetlight', 'road', 'trash', 'greenery', 'playground', 'water', 'traffic', 'other']
type Tab = 'map' | 'city' | 'vote' | 'election' | 'survey' | 'office' | 'paper' | 'chat' | 'log'

/** The shared, permanent Dobrich: one city for every player. */
export default function MultiplayerApp() {
  const [identity, setIdentity] = useState<Identity | null>(loadIdentity)
  const signOut = () => {
    saveIdentity(null)
    setIdentity(null)
  }
  if (!identity) return <JoinScreen onJoined={(id) => (saveIdentity(id), setIdentity(id))} />
  return <City identity={identity} onSignOut={signOut} />
}

function Shell({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  const { m, lang, setLang } = useMpText()
  return (
    <div className="mp-root">
      <header className="mp-top">
        <button type="button" className="mp-link" onClick={leaveToMenu}>← {m('back')}</button>
        <h1 className="mp-title">{m('title')}</h1>
        <span className="mp-sim" title={m('simulationNote')}>{m('simulation')}</span>
        <span className="mp-spacer" />
        {aside}
        <button type="button" className="mp-chip" onClick={() => setLang(lang === 'bg' ? 'en' : 'bg')} aria-label="Language">
          {lang === 'bg' ? 'EN' : 'БГ'}
        </button>
      </header>
      {children}
    </div>
  )
}

function JoinScreen({ onJoined }: { onJoined: (id: Identity) => void }) {
  const { m, errorText } = useMpText()
  const [nick, setNick] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    try {
      onJoined(await joinCity(nick))
    } catch (err) {
      setProblem(errorText(err instanceof ApiError ? err.code : 'server'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Shell>
      <main className="mp-join">
        <form className="mp-card mp-join-card" onSubmit={submit}>
          <h2>{m('joinTitle')}</h2>
          <p className="mp-dim">{m('joinIntro')}</p>
          <label className="mp-field">
            <span>{m('nickname')}</span>
            <input aria-label={m('nickname')} value={nick} onChange={(e) => setNick(e.target.value)} maxLength={20} minLength={2} required autoFocus autoComplete="nickname" />
            <small>{m('nickHint')}</small>
          </label>
          {problem && <p className="mp-error" role="alert">{problem}</p>}
          <button type="submit" className="mp-btn mp-primary" disabled={busy || nick.trim().length < 2}>{busy ? m('joining') : m('join')}</button>
          <p className="mp-note">{m('simulationNote')}</p>
        </form>
      </main>
    </Shell>
  )
}

/** Seconds left until a server time, with the server clock offset taken into account. */
function useCountdown(view: CityView | null) {
  const [, setTick] = useState(0)
  const [offset, setOffset] = useState(0)
  useEffect(() => {
    if (view) setOffset(view.now - Date.now())
  }, [view])
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return (at: number) => Math.max(0, Math.ceil((at - (Date.now() + offset)) / 1000))
}

function City({ identity, onSignOut }: { identity: Identity; onSignOut: () => void }) {
  const text = useMpText()
  const { m, t, lang, errorText } = text
  const { view, offline, act } = useCity(identity, onSignOut)
  const [tab, setTab] = useState<Tab>(() => (window.innerWidth > 860 ? 'map' : 'city'))
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null)
  const [pending, setPending] = useState(false)
  const [invite, setInvite] = useState(false)
  const [cinema, setCinema] = useState<CinematicPlan | null>(null)
  const devMode = useDevMode()
  const plans = useCinemaPlans()
  // A protest in the shared city is shown to every player.
  const seenProtest = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    const p = view?.game.pending
    const key = p?.kind === 'protest' ? `${view?.game.term}-${view?.game.week}` : null
    // It marches live on the map (no camera taken away); a notice offers to go and look.
    if (seenProtest.current !== undefined && key && key !== seenProtest.current && p) emitCinema({ kind: 'event', event: 'protest', district: p.district })
    seenProtest.current = key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.game.pending])
  const play = (plan: CinematicPlan | null) => {
    if (!plan) return
    setTab('map')
    setCinema(plan)
  }
  // A new term starts live on the map: residents walk into the open town hall, and a small notice
  // says so (not on the first load of the page). The election film stays one click away.
  const lastReveal = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (!view) return
    const reveal = plans.electionReveal(view)
    const id = reveal?.id ?? null
    if (lastReveal.current !== undefined && id && id !== lastReveal.current && view.phase === 'governing') emitCinema({ kind: 'term', term: view.game.term })
    lastReveal.current = id
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.lastElection, view?.phase])
  const left = useCountdown(view)
  useNotifications(view, (text) => setToast({ text }))
  // The shared city's own music; the election countdown uses the vote-count tension.
  const musicScene = view?.phase === 'election' ? 'vote-count' : 'shared-city'
  useEffect(() => setMusicScene(musicScene), [musicScene])
  // Browsers start sound only after a click: the first one on this screen starts the music.
  useEffect(() => {
    const start = () => startGameMusic()
    window.addEventListener('pointerdown', start, { once: true })
    return () => window.removeEventListener('pointerdown', start)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(timer)
  }, [toast])

  const run = async (action: MpAction, done?: string) => {
    setPending(true)
    try {
      const result = await act(action)
      if (done) setToast({ text: done })
      return result
    } catch (err) {
      setToast({ text: errorText(err instanceof ApiError ? err.code : 'server'), bad: true })
      return null
    } finally {
      setPending(false)
    }
  }

  if (!view) {
    return (
      <Shell>
        <main className="mp-join"><p className="mp-dim">{offline ? m('offline') : m('reconnecting')}</p></main>
      </Shell>
    )
  }
  const me = view.me
  const game = view.game
  const tabs: { id: Tab; label: string; badge?: boolean }[] = [
    { id: 'map', label: m('tabMap') },
    { id: 'city', label: m('tabCity') },
    { id: 'vote', label: m('tabVote'), badge: !view.ballot?.myPriority },
    { id: 'election', label: m('tabElection'), badge: view.phase === 'election' && !view.election?.myBallot },
    { id: 'survey', label: m('tabSurvey'), badge: view.surveys.some((s) => !s.mine) },
    { id: 'office', label: m('tabMayor'), badge: me?.isMayor },
    { id: 'paper', label: m('tabPaper') },
    { id: 'chat', label: m('tabChat') },
    { id: 'log', label: m('tabLog') },
  ]

  return (
    <Shell aside={<>
      <span className="mp-dim mp-hide-narrow">{m('online', { n: view.online })} · {m('you')}: <b>{me?.nick ?? identity.nick}</b></span>
      <button type="button" className="mp-chip" onClick={() => setInvite(true)}>{m('invite')}</button>
    </>}>
      {offline && <div className="mp-banner mp-bad" role="status">{m('offline')}</div>}
      <section className="mp-status" aria-label={m('tabCity')}>
        <Stat label={m('phase_' + view.phase as 'phase_governing')} value={view.mayor ? m('mayorIs', { nick: view.mayor.nick }) : m('noMayor')} />
        <Stat label={m('term', { term: game.term })} value={m('weekOf', { week: game.week, weeks: game.weeks })} />
        <Stat label={m('budget')} value={euro(game.budget, lang)} hint={m('nextIncome', { amount: euro(game.nextIncome, lang) })} />
        <Stat label={m('approval')} value={`${game.approval} %`} chart={<Spark values={game.history} />} />
        <Stat label={m('level', { level: game.level })} value={t(`level_${game.level}` as TKey)} />
        <Stat label={m(`season_${view.season}`)} value={view.weather ? `${m(`weather_${view.weather.kind}`)} · ${view.weather.temperature}°C` : '—'} hint={m('seasonNote')} />
      </section>

      {view.handover && (
        <div className="mp-banner" role="status">
          {view.handover.to.id === me?.id ? (
            <>
              <span>{m('handoverYou')} ({left(view.handover.until)} s)</span>
              <button type="button" className="mp-btn mp-primary" disabled={pending} onClick={() => run({ type: 'acceptHandover' })}>{m('accept')}</button>
              <button type="button" className="mp-btn" disabled={pending} onClick={() => run({ type: 'declineHandover' })}>{m('decline')}</button>
            </>
          ) : (
            <span>{m('handoverOther', { nick: view.handover.to.nick })}</span>
          )}
        </div>
      )}
      {view.phase === 'termEnd' && <TermEnd view={view} pending={pending} run={run} onFilm={() => play(plans.termReplay(view))} />}

      <nav className="mp-tabs" role="tablist">
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className={`mp-tab ${tab === x.id ? 'mp-on' : ''}`} onClick={() => setTab(x.id)}>
            {x.label}
            {x.badge && <i className="mp-dot" aria-hidden />}
          </button>
        ))}
      </nav>

      <main className="mp-main">
        {tab === 'map' && <Suspense fallback={<p className="mp-dim">…</p>}><MpMap view={view} pending={pending} run={run} cinema={cinema} onCinemaDone={() => setCinema(null)} /></Suspense>}
        {tab === 'city' && <CityTab view={view} pending={pending} run={run} />}
        {tab === 'vote' && <VoteTab view={view} pending={pending} run={run} left={left} />}
        {tab === 'election' && <ElectionTab view={view} pending={pending} run={run} left={left} />}
        {tab === 'survey' && <SurveyTab view={view} pending={pending} run={run} />}
        {tab === 'office' && <OfficeTab view={view} pending={pending} run={run} left={left} identity={identity} />}
        {tab === 'paper' && <PaperTab view={view} identity={identity} onFilm={(paper) => play(plans.weekRecap(paper))} />}
        {tab === 'chat' && <ChatTab view={view} identity={identity} />}
        {tab === 'log' && <LogTab view={view} pending={pending} run={run} />}
      </main>

      <footer className="mp-foot">
        <span className="mp-note">{m('simulationNote')}</span>
        <a className="mp-link" href="#live">{m('projector')}</a>
        <button type="button" className="mp-link" onClick={onSignOut}>{m('signOut')}</button>
      </footer>
      {invite && (
        <div className="mp-modal" role="dialog" aria-modal="true" aria-label={m('inviteTitle')} onClick={(e) => e.target === e.currentTarget && setInvite(false)}>
          <div className="mp-card mp-invite">
            <h2>{m('inviteTitle')}</h2>
            <Qr text={joinUrl()} label={m('inviteTitle')} />
            <code>{joinUrl()}</code>
            <button type="button" className="mp-btn" onClick={() => setInvite(false)}>{t('close')}</button>
          </div>
        </div>
      )}
      {toast && <div className={`mp-toast ${toast.bad ? 'mp-bad' : ''}`} role="status">{toast.text}</div>}
      {devMode && <DevPanel title="Multiplayer" info={`rev ${view.revision} · ${view.phase} · ${view.online} online · term ${game.term} week ${game.week}`} actions={[
        { label: 'film: election', run: () => play(plans.electionReveal(view)) },
        { label: 'film: week', run: () => view.papers[0] && play(plans.weekRecap(view.papers[0])) },
        { label: 'film: term', run: () => play(plans.termReplay(view)) },
      ]} />}
    </Shell>
  )
}

type Run = (action: MpAction, done?: string) => Promise<Record<string, unknown> | null>

function Stat({ label, value, hint, chart }: { label: string; value: string; hint?: string; chart?: ReactNode }) {
  return (
    <div className="mp-stat">
      <span className="mp-stat-label">{label}</span>
      <span className="mp-stat-value">{value}</span>
      {chart}
      {hint && <span className="mp-stat-hint">{hint}</span>}
    </div>
  )
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const w = 90
  const h = 22
  const points = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - (v / 100) * h}`).join(' ')
  return (
    <svg className="mp-spark" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden>
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function useIssueName() {
  const { issueTitle } = useMpText()
  return (issue: PublicIssue) => issueTitle(issue as unknown as Issue)
}

// ---------- City: reports and districts ----------

function CityTab({ view, pending, run }: { view: CityView; pending: boolean; run: Run }) {
  const { m, t } = useMpText()
  const [filter, setFilter] = useState<'all' | 'new' | 'in_progress' | 'fixed'>('new')
  const name = useIssueName()
  const shown = view.issues.filter((i) => filter === 'all' || i.status === filter).sort((a, b) => b.votes - a.votes).slice(0, 60)
  return (
    <div className="mp-grid">
      <section className="mp-card mp-wide">
        <div className="mp-row">
          <h2>{m('reports')}</h2>
          <span className="mp-spacer" />
          {(['new', 'in_progress', 'fixed', 'all'] as const).map((f) => (
            <button key={f} type="button" className={`mp-chip ${filter === f ? 'mp-on' : ''}`} onClick={() => setFilter(f)}>{m(`filter_${f}`)}</button>
          ))}
        </div>
        <ul className="mp-list">
          {shown.map((issue) => (
            <li key={issue.id} className="mp-item">
              <div className="mp-item-main">
                <b>{name(issue)}</b>
                <span className="mp-dim">
                  {t(districtName(issue.district))} · {t(`status_${issue.status}` as TKey)} · {m('votesShort', { n: issue.votes })}
                  {issue.byPlayer && ` · ${m('byPlayer')}`}
                  {issue.work && ` · ${m('inRepair', { week: issue.work.due })}${issue.work.urgent ? ` (${m('urgent')})` : ''}`}
                </span>
                {issue.note && <q className="mp-quote">{issue.note}{issue.mine && issue.byPlayer && <em> · {m('pendingReview')}</em>}</q>}
              </div>
              {issue.status === 'new' && (
                <button type="button" className={`mp-btn ${issue.supported ? 'mp-on' : ''}`} disabled={pending} aria-pressed={issue.supported}
                  onClick={() => run({ type: 'support', issueId: issue.id, on: !issue.supported })}>
                  {issue.supported ? m('supported') : m('support')}
                </button>
              )}
              {!issue.mine && (
                <button type="button" className="mp-icon" title={issue.flagged ? m('flagged') : m('flag')} aria-label={m('flag')} disabled={pending || issue.flagged}
                  onClick={() => run({ type: 'flag', issueId: issue.id }, m('flagged'))}>⚑</button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <div className="mp-side">
        <BadgesCard view={view} />
        <ReportForm view={view} pending={pending} run={run} />
        <section className="mp-card">
          <h2>{m('districts')}</h2>
          <ul className="mp-bars">
            {view.districts.map((d) => (
              <li key={d.id}>
                <span>{t(districtName(d.id))}</span>
                <span className="mp-bar"><i style={{ width: `${d.mood}%` }} className={d.mood < 40 ? 'mp-low' : ''} /></span>
                <b>{d.mood} %</b>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}

function ReportForm({ view, pending, run }: { view: CityView; pending: boolean; run: Run }) {
  const { m, t } = useMpText()
  const [category, setCategory] = useState<IssueCategory>('streetlight')
  const [district, setDistrict] = useState(DISTRICT_IDS[0])
  const [note, setNote] = useState('')
  const me = view.me
  if (!me || view.game.over) return null
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const done = await run({ type: 'fileReport', category, district, note: note.trim() || undefined }, m('fileReport'))
    if (done) setNote('')
  }
  return (
    <form className="mp-card" onSubmit={submit}>
      <h2>{m('fileReport')}</h2>
      <label className="mp-field"><span>{m('category')}</span>
        <select value={category} onChange={(e) => setCategory(e.target.value as IssueCategory)}>
          {CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat_${c}` as TKey)}</option>)}
        </select>
      </label>
      <label className="mp-field"><span>{m('district')}</span>
        <select value={district} onChange={(e) => setDistrict(e.target.value as typeof district)}>
          {DISTRICT_IDS.map((d) => <option key={d} value={d}>{t(districtName(d))}</option>)}
        </select>
      </label>
      <label className="mp-field"><span>{m('comment')}</span>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={280} rows={2} disabled={me.muted} />
        <small>{m('commentHint')}</small>
      </label>
      <div className="mp-row">
        <small className="mp-dim">{m('reportsLeft', { n: me.reportsLeft })}</small>
        <span className="mp-spacer" />
        <button type="submit" className="mp-btn mp-primary" disabled={pending || me.reportsLeft <= 0 || me.muted}>{m('submit')}</button>
      </div>
    </form>
  )
}

// ---------- Votes ----------

function useEventText() {
  const { t, tf, lang } = useMpText()
  const resolve = (v: string | number) => typeof v === 'number' ? v : v
    .replace(/#eur:(-?\d+)/g, (_, n: string) => euro(Number(n), lang))
    .replace(/@(\w+)/g, (all, k: string) => t(k as TKey) ?? all)
  return (kind: string, district?: string) => {
    const story = eventNews(kind as Parameters<typeof eventNews>[0], null, [], district as Parameters<typeof eventNews>[3])
    const vars = Object.fromEntries(Object.entries(story.vars).map(([k, v]) => [k, resolve(v as string | number)]))
    return {
      title: t(`news_${kind}_title` as TKey),
      body: tf(`news_${kind}_body` as TKey, vars),
      option: (c: 'a' | 'b') => ({ label: t(`news_${kind}_opt_${c}` as TKey), hint: tf(`news_${kind}_opt_${c}_hint` as TKey, vars) }),
    }
  }
}

function VoteTab({ view, pending, run, left }: { view: CityView; pending: boolean; run: Run; left: (at: number) => number }) {
  const { m } = useMpText()
  const name = useIssueName()
  const eventText = useEventText()
  const ballot = view.ballot
  if (!ballot) return null
  const totals = new Map(ballot.priority.map((p) => [p.issueId, p.votes]))
  const open = view.issues.filter((i) => i.status === 'new').sort((a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0) || b.votes - a.votes).slice(0, 12)
  const max = Math.max(1, ...ballot.priority.map((p) => p.votes))
  const pendingEvent = view.game.pending
  return (
    <div className="mp-grid">
      <DebateCard view={view} pending={pending} run={run} />
      <section className="mp-card mp-wide">
        <h2>{m('priorityTitle')}</h2>
        <p className="mp-dim">{m('priorityHint')} · {m('priorityVoters', { n: ballot.priorityVoters })}</p>
        <ul className="mp-list">
          {open.map((issue) => {
            const votes = totals.get(issue.id) ?? 0
            const mine = ballot.myPriority === issue.id
            return (
              <li key={issue.id} className={`mp-item ${mine ? 'mp-mine' : ''}`}>
                <div className="mp-item-main">
                  <b>{name(issue)}</b>
                  <span className="mp-bar mp-bar-thin"><i style={{ width: `${(votes / max) * 100}%` }} /></span>
                  <span className="mp-dim">{m('votesShort', { n: votes })}{mine && ` · ${m('myVote')}`}</span>
                </div>
                <button type="button" className={`mp-btn ${mine ? 'mp-on' : ''}`} disabled={pending} aria-pressed={mine}
                  onClick={() => run({ type: 'votePriority', issueId: mine ? null : issue.id })}>
                  {mine ? m('removeVote') : m('voteFor')}
                </button>
              </li>
            )
          })}
        </ul>
        {view.mayor && <p className="mp-note">{left(ballot.advanceAt) > 0 ? m('advanceWait', { s: left(ballot.advanceAt) }) : m('advanceReady')}</p>}
      </section>
      {pendingEvent && ballot.event && (
        <section className="mp-card">
          <h2>{m('eventTitle')}</h2>
          {(() => {
            const e = eventText(pendingEvent.kind, pendingEvent.district)
            return (
              <>
                <h3>{e.title}</h3>
                <p className="mp-dim">{e.body}</p>
                <p className="mp-note">{m('eventHint')}</p>
                {eventOptions(pendingEvent.kind).map((c) => {
                  const o = e.option(c as 'a' | 'b')
                  const mine = ballot.myEvent === c
                  return (
                    <button key={c} type="button" className={`mp-option ${mine ? 'mp-on' : ''}`} disabled={pending} aria-pressed={mine}
                      onClick={() => run({ type: 'voteEvent', choice: mine ? null : (c as 'a' | 'b') })}>
                      <b>{c.toUpperCase()}. {o.label}</b>
                      <small>{o.hint}</small>
                      <span className="mp-count">{m('votesShort', { n: ballot.event![c as 'a' | 'b'] })}</span>
                    </button>
                  )
                })}
              </>
            )
          })()}
        </section>
      )}
    </div>
  )
}

// ---------- Election ----------

function ElectionTab({ view, pending, run, left }: { view: CityView; pending: boolean; run: Run; left: (at: number) => number }) {
  const { m } = useMpText()
  const me = view.me
  const e = view.election
  return (
    <div className="mp-grid">
      <section className="mp-card mp-wide">
        {view.phase === 'nominating' && (
          <>
            <h2>{m('phase_nominating')}</h2>
            <p className="mp-dim">{m('electionStarts', { n: view.config.minPlayers })}</p>
            {view.online < view.config.minPlayers && <p className="mp-note">{m('electionWaiting', { online: view.online, n: view.config.minPlayers })}</p>}
            <h3>{m('candidates')}</h3>
            {view.candidates.length ? <ul className="mp-names">{view.candidates.map((c) => <li key={c.id}>{c.nick}</li>)}</ul> : <p className="mp-dim">{m('noCandidates')}</p>}
            {me && (me.isCandidate
              ? <button type="button" className="mp-btn" disabled={pending} onClick={() => run({ type: 'withdraw' })}>{m('withdraw')}</button>
              : <button type="button" className="mp-btn mp-primary" disabled={pending} onClick={() => run({ type: 'nominate' })}>{m('nominateMe')}</button>)}
          </>
        )}
        {view.phase === 'election' && e && (
          <>
            {e.candidates.some((c) => c.id === view.ai.id) && <AiPlatform view={view} />}
            <h2>{m('phase_election')} {e.round > 1 && `· ${m('runoff')}`}</h2>
            <p className="mp-dim">{m('electionCloses', { s: left(e.closesAt) })} · {m('ballots', { n: e.ballots })}</p>
            <ul className="mp-list">
              {e.candidates.map((c) => {
                const mine = e.myBallot === c.id
                return (
                  <li key={c.id} className={`mp-item ${mine ? 'mp-mine' : ''}`}>
                    <div className="mp-item-main"><b>{c.nick}</b><span className="mp-dim">{m('votesShort', { n: c.votes })}{mine && ` · ${m('yourBallot')}`}</span></div>
                    <button type="button" className={`mp-btn ${mine ? 'mp-on' : 'mp-primary'}`} disabled={pending || mine} onClick={() => run({ type: 'ballot', candidate: c.id })}>{m('voteFor')}</button>
                  </li>
                )
              })}
            </ul>
            {me && !me.isCandidate && e.round === 1 && (
              <button type="button" className="mp-btn" disabled={pending} onClick={() => run({ type: 'nominate' })}>{m('nominateMe')}</button>
            )}
          </>
        )}
        {(view.phase === 'governing' || view.phase === 'handover' || view.phase === 'termEnd') && (
          <>
            <h2>{view.mayor ? m('mayorIs', { nick: view.mayor.nick }) : m('noMayor')}</h2>
            {view.mayor && <p className="mp-note">{m('inactiveIn', { s: view.config.mayorTimeoutSeconds })}</p>}
          </>
        )}
        {view.lastElection && (
          <>
            <h3>{m('lastElection')}</h3>
            <ul className="mp-names">{view.lastElection.totals.map((c) => <li key={c.id}>{c.nick}: {m('votesShort', { n: c.votes })}</li>)}</ul>
            {view.lastElection.runnerUp && <p className="mp-dim">{m('runnerUp', { nick: view.lastElection.runnerUp.nick })}</p>}
          </>
        )}
      </section>
    </div>
  )
}

// ---------- Surveys ----------

function SurveyTab({ view, pending, run }: { view: CityView; pending: boolean; run: Run }) {
  const { m } = useMpText()
  if (!view.surveys.length) return <section className="mp-card"><p className="mp-dim">{m('noSurvey')}</p></section>
  return (
    <div className="mp-grid">
      {view.surveys.map((s) => <SurveyCard key={s.id} survey={s} pending={pending} run={run} canAnswer={Boolean(view.me)} />)}
    </div>
  )
}

function SurveyCard({ survey, pending, run, canAnswer }: { survey: SurveyView; pending: boolean; run: Run; canAnswer: boolean }) {
  const { m, t } = useMpText()
  const [answers, setAnswers] = useState<SurveyAnswers>(survey.mine ?? { rating: 0 })
  const send = (next: SurveyAnswers) => {
    setAnswers(next)
    if (next.rating && survey.kind === 'week') void run({ type: 'survey', surveyId: survey.id, answers: next }, m('thanks'))
  }
  const total = survey.responses
  return (
    <section className="mp-card">
      <h2>{survey.kind === 'week' ? m('surveyWeek', { week: survey.week }) : m('surveyTerm', { term: survey.term })}</h2>
      <div className="mp-scale" role="radiogroup" aria-label={m('rating')}>
        {[1, 2, 3, 4, 5].map((r) => (
          <button key={r} type="button" role="radio" aria-checked={answers.rating === r} aria-label={`${r} / 5`} className={`mp-face ${answers.rating === r ? 'mp-on' : ''}`} disabled={pending || !canAnswer}
            onClick={() => send({ ...answers, rating: r })}>
            <span aria-hidden>{['😞', '🙁', '😐', '🙂', '😊'][r - 1]}</span>
            <small>{survey.totals.rating[r - 1]}</small>
          </button>
        ))}
      </div>
      {survey.kind === 'term' && (
        <>
          <label className="mp-field"><span>{m('focus')}</span>
            <select value={answers.focus ?? ''} onChange={(e) => setAnswers({ ...answers, focus: (e.target.value || undefined) as IssueCategory | undefined })}>
              <option value="">—</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat_${c}` as TKey)}{survey.totals.focus[c] ? ` (${survey.totals.focus[c]})` : ''}</option>)}
            </select>
          </label>
          <fieldset className="mp-field"><legend>{m('reelect')}</legend>
            <div className="mp-row">
              {(['yes', 'no', 'unsure'] as const).map((r) => (
                <button key={r} type="button" className={`mp-chip ${answers.reelect === r ? 'mp-on' : ''}`} onClick={() => setAnswers({ ...answers, reelect: r })}>
                  {m(`reelect_${r}`)} ({survey.totals.reelect[r]})
                </button>
              ))}
            </div>
          </fieldset>
          <label className="mp-field"><span>{m('comment')}</span>
            <textarea rows={2} maxLength={280} value={answers.comment ?? ''} onChange={(e) => setAnswers({ ...answers, comment: e.target.value })} />
            <small>{m('commentHint')}</small>
          </label>
          <button type="button" className="mp-btn mp-primary" disabled={pending || !answers.rating || !canAnswer}
            onClick={() => run({ type: 'survey', surveyId: survey.id, answers: { ...answers, comment: answers.comment?.trim() || undefined } }, m('thanks'))}>{m('submit')}</button>
        </>
      )}
      <p className="mp-note">{m('responses', { n: total })}{survey.mine && ` · ${m('thanks')}`}</p>
    </section>
  )
}

// ---------- The mayor's office ----------

function OfficeTab({ view, pending, run, left, identity }: { view: CityView; pending: boolean; run: Run; left: (at: number) => number; identity: Identity }) {
  const { m, t, lang } = useMpText()
  const name = useIssueName()
  const eventText = useEventText()
  const [reason, setReason] = useState('')
  const game = view.game
  const isMayor = Boolean(view.me?.isMayor)
  const priority = new Map(view.ballot?.priority.map((p) => [p.issueId, p.votes]) ?? [])
  const open = view.issues.filter((i) => i.status === 'new').sort((a, b) => (priority.get(b.id) ?? 0) - (priority.get(a.id) ?? 0) || b.votes - a.votes).slice(0, 15)
  const withReason = async (action: MpAction) => {
    const done = await run({ ...action, ...(reason.trim() ? { reason: reason.trim() } : {}) } as MpAction)
    if (done) setReason('')
  }
  const waitFor = view.ballot ? left(view.ballot.advanceAt) : 0
  const actionState = { ...game, mood: 0 }

  return (
    <div className="mp-grid">
      <section className="mp-card mp-wide">
        <div className="mp-row">
          <h2>{m('mayorDesk')}</h2>
          <span className="mp-spacer" />
          {isMayor && <button type="button" className="mp-link" disabled={pending} onClick={() => run({ type: 'resign' })}>{m('resign')}</button>}
        </div>
        {view.ai.isMayor ? <p className="mp-banner mp-soft">🤖 {m('aiMayor')}</p> : !isMayor && <p className="mp-dim">{m('notYourDesk')}</p>}
        <div className="mp-meters">
          <span>{m('power')} <b>{game.power}</b></span>
          <span>{m('morale')} <b>{game.morale}</b></span>
          <span>{m('scandal')} <b>{game.scandal} %</b></span>
          <span>{m('meetingsLeft', { n: game.agenda })}</span>
          {game.goal && <span>{m('goal')}: <b>{t(`goal_${game.goal.kind}_short` as TKey)}</b> {game.goal.progress}/{game.goal.target}{game.goal.done && ' ✓'}</span>}
        </div>
        {isMayor && <VoiceCommand view={view} token={identity.token} run={(action) => run(action)} />}
        {isMayor && (
          <label className="mp-field"><span>{m('reason')}</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
          </label>
        )}
        <ul className="mp-list">
          {open.map((issue) => {
            const cost = debatePrice(repairPrice(issue as unknown as Issue, false, game.policies), issue.category, view.debate.result)
            const urgentCost = debatePrice(repairPrice(issue as unknown as Issue, true, game.policies), issue.category, view.debate.result)
            return (
              <li key={issue.id} className="mp-item">
                <div className="mp-item-main">
                  <b>{name(issue)}</b>
                  <span className="mp-dim">{t(districtName(issue.district))} · {m('votesShort', { n: issue.votes })} · {m('priorityVoters', { n: priority.get(issue.id) ?? 0 })}</span>
                </div>
                {isMayor && (
                  <>
                    <button type="button" className="mp-btn mp-primary" disabled={pending || cost > game.budget} onClick={() => withReason({ type: 'repair', issueId: issue.id, urgent: false })}>
                      {m('repair', { cost: euro(cost, lang) })}
                    </button>
                    {urgentUnlocked(game.level) && (
                      <button type="button" className="mp-btn" disabled={pending || urgentCost > game.budget} onClick={() => withReason({ type: 'repair', issueId: issue.id, urgent: true })}>
                        {m('repairUrgent', { cost: euro(urgentCost, lang) })}
                      </button>
                    )}
                  </>
                )}
              </li>
            )
          })}
        </ul>
        {isMayor && !game.over && (
          <div className="mp-row mp-advance">
            <span className="mp-dim">{waitFor > 0 ? m('advanceWait', { s: waitFor }) : m('advanceReady')}</span>
            <span className="mp-spacer" />
            <button type="button" className="mp-btn mp-primary mp-big" disabled={pending || waitFor > 0} onClick={() => withReason({ type: 'advanceWeek' })}>{m('advance')}</button>
          </div>
        )}
      </section>

      <div className="mp-side">
        {game.pending && (
          <section className="mp-card">
            {(() => {
              const e = eventText(game.pending.kind, game.pending.district)
              return (
                <>
                  <h2>{e.title}</h2>
                  <p className="mp-dim">{e.body}</p>
                  {view.ballot?.event && <p className="mp-note">{m('residentsSay', { a: view.ballot.event.a, b: view.ballot.event.b })}</p>}
                  {isMayor && eventOptions(game.pending.kind).map((c) => {
                    const o = e.option(c as 'a' | 'b')
                    return (
                      <button key={c} type="button" className="mp-option" disabled={pending} onClick={() => withReason({ type: 'eventChoice', choice: c as 'a' | 'b' })}>
                        <b>{c.toUpperCase()}. {o.label}</b><small>{o.hint}</small>
                      </button>
                    )
                  })}
                </>
              )
            })()}
          </section>
        )}
        <section className="mp-card">
          <h2>{m('policies')}</h2>
          <ul className="mp-list mp-compact">
            {POLICY_IDS.map((id) => {
              const on = game.policies.includes(id)
              const locked = game.level < policyLevel(id)
              const full = !on && game.policies.length >= policySlots(game.level)
              return (
                <li key={id} className="mp-item">
                  <div className="mp-item-main"><b>{t(`policy_${id}_name` as TKey)}</b><span className="mp-dim">{t(`policy_${id}_desc` as TKey)}</span></div>
                  {isMayor && <button type="button" className={`mp-btn ${on ? 'mp-on' : ''}`} disabled={pending || locked || full} onClick={() => withReason({ type: 'policy', policy: id })}>{on ? '✓' : '+'}</button>}
                </li>
              )
            })}
          </ul>
        </section>
        <section className="mp-card">
          <h2>{m('actions')}</h2>
          <ul className="mp-list mp-compact">
            {ACTION_IDS.map((id) => {
              const problem = actionProblem(actionState, id)
              const cost = ACTIONS[id].cost
              return (
                <li key={id} className="mp-item">
                  <div className="mp-item-main">
                    <b>{t(`action_${id}_name` as TKey)}</b>
                    <span className="mp-dim">{[cost.money && euro(cost.money, lang), cost.power && `${m('power')} ${cost.power}`, cost.morale && `${m('morale')} ${cost.morale}`].filter(Boolean).join(' · ')}</span>
                  </div>
                  {isMayor && <button type="button" className="mp-btn" disabled={pending || Boolean(problem)} onClick={() => withReason({ type: 'mayorAction', action: id })}>▶</button>}
                </li>
              )
            })}
          </ul>
        </section>
        {isMayor && <ReportCard request={() => requestReport(identity.token, lang)} />}
        {isMayor && <BriefingCard request={() => requestBriefing(identity.token, lang)} title={m('briefing')} />}
      </div>
    </div>
  )
}

export function BriefingCard({ request, title }: { request: () => Promise<Briefing>; title: string }) {
  const { m, errorText } = useMpText()
  const [briefing, setBriefing] = useState<Briefing | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const ask = async () => {
    setBusy(true)
    setProblem(null)
    try {
      setBriefing(await request())
    } catch (err) {
      setProblem(errorText(err instanceof ApiError ? err.code : 'server'))
    } finally {
      setBusy(false)
    }
  }
  const sections: [keyof Pick<Briefing, 'direct' | 'links' | 'uncertainty' | 'options'>, 'briefingDirect' | 'briefingLinks' | 'briefingUncertainty' | 'briefingOptions'][] = [
    ['direct', 'briefingDirect'], ['links', 'briefingLinks'], ['uncertainty', 'briefingUncertainty'], ['options', 'briefingOptions'],
  ]
  return (
    <section className="mp-card mp-briefing">
      <div className="mp-row">
        <h2>{title}</h2>
        <span className="mp-spacer" />
        <button type="button" className="mp-btn mp-primary" disabled={busy} onClick={ask}>{busy ? m('briefingLoading') : briefing?.notice === 'failed' ? m('briefingRetry') : m('briefingAsk')}</button>
      </div>
      {problem && <p className="mp-error">{problem}</p>}
      {briefing && (
        <>
          <p className="mp-note">
            {briefing.source === 'gemini' ? m('briefingGemini', { model: briefing.model ?? '' }) : m('briefingBuiltin')}
            {briefing.cached && ` · ${m('briefingCached')}`} · {m('simulation')}
          </p>
          {briefing.notice && <p className="mp-banner mp-soft">{m(`notice_${briefing.notice}`)}</p>}
          {sections.map(([key, label]) => briefing[key].length > 0 && (
            <div key={key} className={`mp-brief-${key}`}>
              <h3>{m(label)}</h3>
              <ul>
                {briefing[key].map((item, i) => (
                  <li key={i}>{item.text}{item.refs.length > 0 && <span className="mp-refs"> [{item.refs.join(', ')}]</span>}</li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  )
}

// ---------- Term end and the public log ----------

function TermEnd({ view, pending, run, onFilm }: { view: CityView; pending: boolean; run: Run; onFilm: () => void }) {
  const { m, t, lang } = useMpText()
  const recap = view.recaps[0]
  return (
    <section className="mp-card mp-term">
      <h2>{m('termOver', { term: recap?.term ?? view.game.term })}</h2>
      {recap && (
        <>
          <p><b>{t(recap.grade as TKey)}</b></p>
          <p className="mp-dim">{m('recapLine', { approval: recap.approval, repairs: recap.repairs, budget: euro(recap.budget, lang), decisions: recap.decisions, responses: recap.surveyResponses })}</p>
          <Spark values={recap.approvalHistory} />
        </>
      )}
      <div className="mp-row">
        <button type="button" className="mp-btn mp-primary" onClick={onFilm}>🎬 {m('cine_watchTerm')}</button>
        <button type="button" className="mp-btn" disabled={pending} onClick={() => run({ type: 'freshTerm' })}>{m('freshTerm')}</button>
      </div>
    </section>
  )
}

function LogTab({ view, pending, run }: { view: CityView; pending: boolean; run: Run }) {
  const { m, kindName, t, lang } = useMpText()
  const [editing, setEditing] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const isMayor = Boolean(view.me?.isMayor)
  if (!view.log.length) return <section className="mp-card"><p className="mp-dim">{m('logEmpty')}</p></section>
  const describe = (summary: Record<string, unknown>) => {
    const parts: string[] = []
    if (typeof summary.category === 'string') parts.push(t(`cat_${summary.category}` as TKey))
    if (typeof summary.district === 'string') parts.push(t(districtName(summary.district as never)))
    if (typeof summary.policy === 'string') parts.push(t(`policy_${summary.policy}_name` as TKey))
    if (typeof summary.action === 'string') parts.push(t(`action_${summary.action}_name` as TKey))
    if (typeof summary.event === 'string') parts.push(t(`news_${summary.event}_title` as TKey) ?? summary.event)
    if (typeof summary.choice === 'string') parts.push(summary.choice.toUpperCase())
    if (typeof summary.repairsFinished === 'number') parts.push(`✓ ${summary.repairsFinished}`)
    if (typeof summary.approvalAfter === 'number') parts.push(`${m('approval')} ${summary.approvalAfter} %`)
    if (typeof summary.voters === 'number') parts.push(m('priorityVoters', { n: summary.voters }))
    if (typeof summary.responses === 'number') parts.push(m('responses', { n: summary.responses }))
    return parts.filter((p) => typeof p === 'string' && p).join(' · ')
  }
  return (
    <section className="mp-card">
      <h2>{m('tabLog')}</h2>
      <ol className="mp-log">
        {view.log.map((d) => (
          <li key={d.ref}>
            <span className="mp-ref">{d.ref}</span>
            <span className="mp-dim">{m('weekOf', { week: d.week, weeks: 12 })}</span>
            <b>{kindName(d.kind)}</b>
            <span>{describe(d.summary)}</span>
            {d.reason && <q className="mp-quote">{d.reasonI18n?.[lang] ?? d.reason}</q>}
            {isMayor && d.role === 'mayor' && d.term === view.game.term && d.kind !== 'mayor.reason_edited' && (editing === d.ref ? (
              <form className="mp-row" onSubmit={async (e) => {
                e.preventDefault()
                if (await run({ type: 'reason', ref: d.ref, reason })) setEditing(null)
              }}>
                <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} aria-label={m('reason')} />
                <button type="submit" className="mp-btn" disabled={pending || !reason.trim()}>{m('save')}</button>
              </form>
            ) : (
              <button type="button" className="mp-link" onClick={() => (setEditing(d.ref), setReason(d.reason ?? ''))}>{m('editReason')}</button>
            ))}
          </li>
        ))}
      </ol>
    </section>
  )
}

// ---------- Notifications, debate, badges, chat ----------

/** Short messages when something the player cares about changes in the shared city. */
function useNotifications(view: CityView | null, notify: (text: string) => void) {
  const { m } = useMpText()
  const name = useIssueName()
  const previous = useRef<CityView | null>(null)
  useEffect(() => {
    const before = previous.current
    previous.current = view
    if (!view || !before || !view.me || before.me?.id !== view.me.id) return
    const was = new Map(before.issues.map((i) => [i.id, i]))
    const messages: string[] = []
    for (const issue of view.issues) {
      const old = was.get(issue.id)
      if (!old || old.status === issue.status) continue
      if (issue.status === 'in_progress' && before.ballot?.myPriority === issue.id) messages.push(m('notify_priority', { name: name(issue) }))
      else if (issue.status === 'fixed' && issue.mine) messages.push(m('notify_mine', { name: name(issue) }))
      else if (issue.status === 'fixed' && issue.supported) messages.push(m('notify_fixed', { name: name(issue) }))
    }
    if (view.me.isMayor && !before.me.isMayor) messages.push(m('notify_elected'))
    if (view.ai.isMayor && !before.ai?.isMayor) messages.push(`🤖 ${m('notify_aiElected')}`)
    if (view.phase === 'election' && before.phase !== 'election') messages.push(m('notify_election'))
    if (view.handover?.to.id === view.me.id && before.handover?.to.id !== view.me.id) messages.push(m('notify_handover'))
    for (const badge of view.me.badges.filter((b) => !before.me!.badges.includes(b))) messages.push(`${BADGE_ICONS[badge]} ${m('badgeEarned', { name: m(`badge_${badge}`) })}`)
    if (messages.length) notify(messages.join(' · '))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])
}

function DebateCard({ view, pending, run }: { view: CityView; pending: boolean; run: Run }) {
  const { m } = useMpText()
  const debate = view.debate
  const pct = Math.round(debate.discount * 100)
  if (!debate.open && !debate.result && view.game.week > DEBATE_WEEKS + 1) return null
  const max = Math.max(1, ...Object.values(debate.totals))
  return (
    <section className="mp-card mp-wide">
      <h2>{m('debateTitle')}</h2>
      {debate.open ? (
        <>
          <p className="mp-dim">{m('debateHint', { week: debate.closesAfterWeek, pct })} · {m('debateVoters', { n: debate.voters })}</p>
          <div className="mp-areas">
            {(Object.keys(BUDGET_AREAS) as BudgetArea[]).map((area) => {
              const mine = debate.myVote === area
              return (
                <button key={area} type="button" className={`mp-option ${mine ? 'mp-on' : ''}`} disabled={pending || !view.me} aria-pressed={mine}
                  onClick={() => run({ type: 'voteBudget', area: mine ? null : area })}>
                  <b>{m(`area_${area}`)}</b>
                  <span className="mp-bar mp-bar-thin"><i style={{ width: `${(debate.totals[area] / max) * 100}%` }} /></span>
                  <span className="mp-count">{m('votesShort', { n: debate.totals[area] })}</span>
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <p className="mp-note">{debate.result ? m('debateResult', { area: m(`area_${debate.result}`), pct }) : m('debateNone')}</p>
      )}
    </section>
  )
}

function BadgesCard({ view }: { view: CityView }) {
  const { m } = useMpText()
  if (!view.me) return null
  return (
    <section className="mp-card">
      <h2>{m('badgesTitle')}</h2>
      {view.me.badges.length ? (
        <ul className="mp-badges">
          {view.me.badges.map((b) => <li key={b} title={m(`badge_${b}`)}><span aria-hidden>{BADGE_ICONS[b]}</span>{m(`badge_${b}`)}</li>)}
        </ul>
      ) : <p className="mp-dim">{m('badgesNone')}</p>}
      {view.me.streak > 1 && <p className="mp-note">🔥 {m('streak', { n: view.me.streak })}</p>}
    </section>
  )
}

function ChatTab({ view, identity }: { view: CityView; identity: Identity }) {
  const { m, errorText } = useMpText()
  const { messages, send, flag } = useChat(identity.token, view.chatSeq)
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [messages.length])
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draft.trim()) return
    setProblem(null)
    try {
      await send(draft.trim())
      setDraft('')
    } catch (err) {
      setProblem(errorText(err instanceof ApiError ? err.code : 'server'))
    }
  }
  return (
    <section className="mp-card mp-chat">
      <h2>{m('tabChat')}</h2>
      <ol ref={list} className="mp-chat-list" aria-live="polite">
        {!messages.length && <li className="mp-dim">{m('chatEmpty')}</li>}
        {messages.map((msg) => (
          <li key={msg.seq} className={msg.mine ? 'mp-mine' : ''}>
            <b>{msg.nick}</b> <span>{msg.text}</span>
            {!msg.mine && !msg.flagged && <button type="button" className="mp-icon" aria-label={m('chatFlag')} title={m('chatFlag')} onClick={() => void flag(msg.seq)}>⚑</button>}
          </li>
        ))}
      </ol>
      <form className="mp-row" onSubmit={submit}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={200} placeholder={m('chatPlaceholder')} aria-label={m('chatPlaceholder')} disabled={view.me?.muted} style={{ flex: 1 }} />
        <button type="submit" className="mp-btn mp-primary" disabled={!draft.trim() || view.me?.muted}>{m('chatSend')}</button>
      </form>
      {problem && <p className="mp-error">{problem}</p>}
      <p className="mp-note">{m('chatHint')}</p>
    </section>
  )
}

function AiPlatform({ view }: { view: CityView }) {
  const { m, t } = useMpText()
  return (
    <div className="mp-ai">
      <h3>🤖 {m('aiPlatform')}</h3>
      <ul>
        {view.ai.promises.map((p, i) => (
          <li key={i}>
            {p.kind === 'loudest'
              ? m('aiPromise_loudest', { cat: t(`cat_${p.category}` as TKey), district: t(districtName(p.district)), votes: p.votes })
              : p.kind === 'district'
                ? m('aiPromise_district', { district: t(districtName(p.district)), mood: p.mood })
                : m('aiPromise_listen')}
          </li>
        ))}
      </ul>
      <p className="mp-note">{m('aiPlatformNote')}</p>
    </div>
  )
}

function PaperTab({ view, identity, onFilm }: { view: CityView; identity: Identity; onFilm: (paper: Paper) => void }) {
  const { m } = useMpText()
  const [index, setIndex] = useState(0)
  const paper = view.papers[index] ?? view.papers[0]
  if (!paper) return <section className="mp-card"><p className="mp-dim">{m('paper_empty')}</p></section>
  return (
    <div className="mp-paper-tab">
      {view.papers.length > 1 && (
        <div className="mp-row">
          {view.papers.map((p, i) => (
            <button key={p.id} type="button" className={`mp-chip ${i === index ? 'mp-on' : ''}`} onClick={() => setIndex(i)}>{m('weekOf', { week: p.week, weeks: 12 })}</button>
          ))}
        </div>
      )}
      <div className="mp-row"><button type="button" className="mp-btn mp-primary" onClick={() => onFilm(paper)}>🎬 {m('cine_watchWeek')}</button></div>
      <Newspaper paper={paper} token={identity.token} canAskAi={Boolean(view.me?.isMayor || view.ai.isMayor)} />
    </div>
  )
}
