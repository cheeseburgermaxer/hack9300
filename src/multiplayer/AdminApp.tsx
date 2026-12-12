import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { districtName } from '../game/districts'
import { euro } from '../game/mayor'
import type { TKey } from '../i18n'
import type { IssueCategory } from '../types'
import { api, ApiError, leaveToMenu, loadAdmin, saveAdmin, type AdminSession } from './client'
import { BriefingCard } from './MultiplayerApp'
import type { Briefing, CityReport, MpConfig, SurveyTotals } from './protocol'
import { ReportCard } from '../report/CityReport'
import { useMpText } from './text'
import './mp.css'

type Tab = 'overview' | 'decisions' | 'moderation' | 'briefing' | 'export' | 'staff' | 'settings'

/** The municipal staff dashboard. Every request carries the session token; the server checks it. */
export default function AdminApp() {
  const [session, setSession] = useState<AdminSession | null>(loadAdmin)
  const lock = useCallback(() => {
    const token = session?.token
    saveAdmin(null)
    setSession(null)
    if (token) void api('POST', '/api/admin/logout', { token }).catch(() => {})
  }, [session])
  if (!session) return <Unlock onUnlocked={(s) => (saveAdmin(s), setSession(s))} />
  return <Dashboard session={session} onLock={lock} onExpired={() => (saveAdmin(null), setSession(null))} />
}

function Frame({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  const { m, lang, setLang } = useMpText()
  return (
    <div className="mp-root mp-admin">
      <header className="mp-top">
        <button type="button" className="mp-link" onClick={leaveToMenu}>← {m('back')}</button>
        <h1 className="mp-title">{m('adminTitle')}</h1>
        <span className="mp-sim" title={m('simulationNote')}>{m('simulation')}</span>
        <span className="mp-spacer" />
        {aside}
        <button type="button" className="mp-chip" onClick={() => setLang(lang === 'bg' ? 'en' : 'bg')} aria-label="Language">{lang === 'bg' ? 'EN' : 'БГ'}</button>
      </header>
      {children}
    </div>
  )
}

function Unlock({ onUnlocked }: { onUnlocked: (s: AdminSession) => void }) {
  const { m, errorText } = useMpText()
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    try {
      onUnlocked(await api<AdminSession>('POST', '/api/admin/unlock', { body: { key } }))
    } catch (err) {
      setProblem(errorText(err instanceof ApiError ? err.code : 'server'))
    } finally {
      setBusy(false)
      setKey('')
    }
  }
  return (
    <Frame>
      <main className="mp-join">
        <form className="mp-card mp-join-card" onSubmit={submit}>
          <h2>{m('adminUnlock')}</h2>
          <label className="mp-field">
            <span>{m('adminKey')}</span>
            <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" required autoFocus />
            <small>{m('adminKeyHint')}</small>
          </label>
          {problem && <p className="mp-error" role="alert">{problem}</p>}
          <button type="submit" className="mp-btn mp-primary" disabled={busy || key.length < 12}>{m('adminUnlock')}</button>
        </form>
      </main>
    </Frame>
  )
}

/** Calls the staff API; an expired session sends the user back to the unlock screen. */
function useAdminApi(session: AdminSession, onExpired: () => void) {
  return useCallback(async <T,>(method: string, path: string, body?: unknown): Promise<T> => {
    try {
      return await api<T>(method, `/api/admin${path}`, { token: session.token, body })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'unauthorized') onExpired()
      throw err
    }
  }, [session, onExpired])
}

type Call = ReturnType<typeof useAdminApi>

function Dashboard({ session, onLock, onExpired }: { session: AdminSession; onLock: () => void; onExpired: () => void }) {
  const { m } = useMpText()
  const call = useAdminApi(session, onExpired)
  const [tab, setTab] = useState<Tab>('overview')
  const [kindFilter, setKindFilter] = useState('')
  const tabs: { id: Tab; label: string }[] = [
    { id: 'overview', label: m('adminOverview') },
    { id: 'decisions', label: m('adminDecisions') },
    { id: 'moderation', label: m('adminModeration') },
    { id: 'briefing', label: m('adminBriefing') },
    { id: 'export', label: m('adminExport') },
    ...(session.role === 'owner' ? [{ id: 'staff' as const, label: m('adminStaff') }, { id: 'settings' as const, label: m('adminSettings') }] : []),
  ]
  return (
    <Frame aside={<button type="button" className="mp-btn" onClick={onLock}>{m('adminLock')}</button>}>
      <div className="mp-banner mp-soft">{m('simulationNote')}</div>
      <nav className="mp-tabs" role="tablist">
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} className={`mp-tab ${tab === x.id ? 'mp-on' : ''}`} onClick={() => setTab(x.id)}>{x.label}</button>
        ))}
      </nav>
      <main className="mp-main">
        {tab === 'overview' && <Overview call={call} openDecisions={(kind) => (setKindFilter(kind), setTab('decisions'))} />}
        {tab === 'decisions' && <Decisions call={call} initialKind={kindFilter} />}
        {tab === 'moderation' && <Moderation call={call} />}
        {tab === 'briefing' && <FullBriefing call={call} />}
        {tab === 'export' && <Export session={session} />}
        {tab === 'staff' && <Staff call={call} />}
        {tab === 'settings' && <Settings call={call} />}
      </main>
    </Frame>
  )
}

function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const { errorText } = useMpText()
  const reload = useCallback(() => {
    load().then(setData, (err) => setProblem(errorText(err instanceof ApiError ? err.code : 'server')))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => reload(), [reload])
  return { data, problem, reload }
}

interface OverviewData {
  term: number
  week: number
  phase: string
  hasMayor: boolean
  players: { online: number; byStatus: Record<string, number> }
  preferences: {
    ballot: { id: string; voters: number; priority: { issueId: string; votes: number; category?: IssueCategory; district?: string }[] }
    mostSupported: { issueId: string; category: IssueCategory; district: string; votes: number }[]
    closedBallots: { id: string; week: number; voters: number; priority: { category: IssueCategory; district: string; votes: number }[]; event: { kind: string; a: number; b: number; decided: string | null } | null }[]
  }
  outcomes: { approvalByWeek: number[]; budget: number; level: number; policies: string[]; repairsThisTerm: number; series: { ref: string; week: number; budget: number; approval: number; districts: { id: string; mood: number }[] }[] }
  surveys: { open: { id: string; kind: string; week: number; responses: number; totals: SurveyTotals }[]; closed: { id: string; kind: string; week: number; responses: number; totals: SurveyTotals }[] }
  recaps: { term: number; approval: number; repairs: number; surveyResponses: number; averageRating: number | null; grade: string }[]
  decisionCounts: { kind: string; n: number }[]
  edits: number
  moderation: { flaggedReports: number; hiddenReports: number; pendingComments: number }
  gemini: { configured: boolean; model: string; override: string; models: string[] }
  dobri: { provider: string; openRouterConfigured: boolean }
}

const average = (rating: number[]) => {
  const n = rating.reduce((a, b) => a + b, 0)
  return n ? (rating.reduce((s, c, i) => s + c * (i + 1), 0) / n).toFixed(1) : '—'
}

function Overview({ call, openDecisions }: { call: Call; openDecisions: (kind: string) => void }) {
  const { m, t, lang, kindName } = useMpText()
  const { data, problem } = useLoad(() => call<OverviewData>('GET', '/overview'), [call])
  if (problem) return <p className="mp-error">{problem}</p>
  if (!data) return <p className="mp-dim">…</p>
  const place = (x: { category?: IssueCategory; district?: string }) =>
    [x.category && t(`cat_${x.category}` as TKey), x.district && t(districtName(x.district as never))].filter(Boolean).join(' · ')
  const surveys = [...data.surveys.open, ...data.surveys.closed]
  return (
    <div className="mp-grid">
      <section className="mp-card">
        <h2>{m('preferences')}</h2>
        <p className="mp-note">{m('preferencesNote')}</p>
        <h3>{m('priorityNow')} · {m('priorityVoters', { n: data.preferences.ballot.voters })}</h3>
        <ol className="mp-ranks">{data.preferences.ballot.priority.map((p) => <li key={p.issueId}>{place(p)} <b>{m('votesShort', { n: p.votes })}</b></li>)}</ol>
        <h3>{m('mostSupported')}</h3>
        <ol className="mp-ranks">{data.preferences.mostSupported.map((p) => <li key={p.issueId}>{place(p)} <b>{m('votesShort', { n: p.votes })}</b></li>)}</ol>
        <h3>{m('closedBallots')}</h3>
        <ul className="mp-ranks">
          {data.preferences.closedBallots.map((b) => (
            <li key={b.id}>{m('weekOf', { week: b.week, weeks: 12 })}: {b.priority[0] ? place(b.priority[0]) : '—'} ({m('priorityVoters', { n: b.voters })})
              {b.event && ` · ${t(`news_${b.event.kind}_title` as TKey)}: A ${b.event.a} / B ${b.event.b}${b.event.decided ? ` → ${b.event.decided.toUpperCase()}` : ''}`}</li>
          ))}
        </ul>
      </section>
      <section className="mp-card">
        <h2>{m('outcomes')}</h2>
        <p className="mp-note">{m('outcomesNote')}</p>
        <p>{m('term', { term: data.term })} · {m('weekOf', { week: data.week, weeks: 12 })} · {m(`phase_${data.phase}` as 'phase_governing')}</p>
        <p>{m('approval')}: <b>{data.outcomes.approvalByWeek.at(-1)} %</b> · {m('budget')}: <b>{euro(data.outcomes.budget, lang)}</b> · {m('level', { level: data.outcomes.level })} · ✓ {data.outcomes.repairsThisTerm}</p>
        <Chart series={data.outcomes.series} />
        <ul className="mp-ranks">
          {data.outcomes.series.slice(-6).map((o) => <li key={o.ref}><span className="mp-ref">{o.ref}</span> {m('weekOf', { week: o.week, weeks: 12 })}: {o.approval} % · {euro(o.budget, lang)}</li>)}
        </ul>
      </section>
      <section className="mp-card">
        <h2>{m('surveyFindings')}</h2>
        {surveys.map((s) => (
          <p key={s.id}>
            <b>{s.kind === 'week' ? m('surveyWeek', { week: s.week }) : m('surveyTerm', { term: data.term })}</b><br />
            <span className="mp-dim">{m('responsesCount', { n: s.responses })} · {m('avgRating', { r: average(s.totals.rating) })} · {s.totals.rating.join(' / ')}</span>
            {s.kind === 'term' && <span className="mp-dim"><br />{m('reelect')}: {m('reelect_yes')} {s.totals.reelect.yes} · {m('reelect_no')} {s.totals.reelect.no} · {m('reelect_unsure')} {s.totals.reelect.unsure}</span>}
          </p>
        ))}
        {data.recaps.map((r) => <p key={r.term} className="mp-dim">{m('termOver', { term: r.term })}: {t(r.grade as TKey)} · {r.approval} % · {m('responsesCount', { n: r.surveyResponses })}</p>)}
      </section>
      <section className="mp-card">
        <h2>{m('adminDecisions')}</h2>
        <p className="mp-note">{m('anonymous')}</p>
        <ul className="mp-ranks">
          {data.decisionCounts.map((c) => (
            <li key={c.kind}><button type="button" className="mp-link" onClick={() => openDecisions(c.kind)}>{kindName(c.kind)}</button> <b>{c.n}</b></li>
          ))}
        </ul>
        <button type="button" className="mp-btn" onClick={() => openDecisions('')}>{m('openDecisions')}</button>
        <p className="mp-dim">{m('flaggedReports')}: {data.moderation.flaggedReports} · {m('pendingComments')}: {data.moderation.pendingComments}</p>
        <p className="mp-dim">{data.gemini.configured ? m('geminiOn', { model: data.gemini.model }) : m('geminiOff')}</p>
      </section>
    </div>
  )
}

function Chart({ series }: { series: { approval: number; budget: number }[] }) {
  if (series.length < 2) return null
  const w = 320
  const h = 90
  const maxBudget = Math.max(1, ...series.map((s) => s.budget))
  const line = (f: (s: { approval: number; budget: number }) => number) =>
    series.map((s, i) => `${((i / (series.length - 1)) * w).toFixed(1)},${(h - f(s) * h).toFixed(1)}`).join(' ')
  return (
    <svg className="mp-chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="approval and budget">
      <polyline points={line((s) => s.approval / 100)} fill="none" stroke="var(--accent)" strokeWidth="2" />
      <polyline points={line((s) => s.budget / maxBudget)} fill="none" stroke="var(--cool)" strokeWidth="1.5" strokeDasharray="4 3" />
    </svg>
  )
}

interface DecisionOut {
  ref: string
  seq: number
  term: number
  week: number
  at: number
  kind: string
  role: string
  detail: Record<string, unknown>
  reverses: string | null
  reason?: string
}

function Decisions({ call, initialKind }: { call: Call; initialKind: string }) {
  const { m, kindName } = useMpText()
  const [kind, setKind] = useState(initialKind)
  const [role, setRole] = useState('')
  const [rows, setRows] = useState<DecisionOut[]>([])
  const [next, setNext] = useState<number | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const load = useCallback(async (before?: number) => {
    const q = new URLSearchParams({ limit: '50', ...(kind ? { kind } : {}), ...(role ? { role } : {}), ...(before ? { before: String(before) } : {}) })
    const data = await call<{ decisions: DecisionOut[]; next: number | null }>('GET', `/decisions?${q}`)
    setRows((r) => (before ? [...r, ...data.decisions] : data.decisions))
    setNext(data.next)
  }, [call, kind, role])
  useEffect(() => {
    void load()
  }, [load])
  return (
    <div className="mp-grid">
      <section className="mp-card mp-wide">
        <div className="mp-row">
          <h2>{m('adminDecisions')}</h2>
          <span className="mp-spacer" />
          <label className="mp-inline">{m('filterKind')} <input value={kind} onChange={(e) => setKind(e.target.value.replace(/[^a-z_.]/g, ''))} placeholder="mayor." /></label>
          <label className="mp-inline">{m('filterRole')}
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">—</option>
              {['resident', 'mayor', 'system', 'admin'].map((r) => <option key={r} value={r}>{m(`role_${r}` as 'role_mayor')}</option>)}
            </select>
          </label>
        </div>
        <p className="mp-note">{m('anonymous')}</p>
        <table className="mp-table">
          <tbody>
            {rows.map((d) => (
              <tr key={d.ref} onClick={() => setOpen(d.ref)} className={open === d.ref ? 'mp-on' : ''}>
                <td className="mp-ref">{d.ref}</td>
                <td>{d.term}.{d.week}</td>
                <td>{new Date(d.at).toLocaleString()}</td>
                <td>{m(`role_${d.role}` as 'role_mayor')}</td>
                <td><b>{kindName(d.kind)}</b> <span className="mp-dim">{d.kind}</span></td>
                <td>{d.reverses && `↺ ${d.reverses}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {next && <button type="button" className="mp-btn" onClick={() => load(next)}>{m('more')}</button>}
      </section>
      {open && <DecisionDetail call={call} refId={open} onOpen={setOpen} />}
    </div>
  )
}

function DecisionDetail({ call, refId, onOpen }: { call: Call; refId: string; onOpen: (ref: string) => void }) {
  const { m, kindName } = useMpText()
  const { data } = useLoad(() => call<{ decision: DecisionOut; replaces: DecisionOut | null; reversedBy: DecisionOut[]; outcomeAfter: { ref: string; approval: number; budget: number } | null }>('GET', `/decisions/${encodeURIComponent(refId)}`), [call, refId])
  if (!data) return null
  const d = data.decision
  return (
    <section className="mp-card">
      <h2>{m('decisionDetail', { ref: d.ref })}</h2>
      <p><b>{kindName(d.kind)}</b> · {m(`role_${d.role}` as 'role_mayor')} · {new Date(d.at).toLocaleString()}</p>
      {d.reason && <q className="mp-quote">{d.reason}</q>}
      <pre className="mp-pre">{JSON.stringify(d.detail, null, 2)}</pre>
      {data.replaces && <p>{m('replaces')}: <button type="button" className="mp-link" onClick={() => onOpen(data.replaces!.ref)}>{data.replaces.ref}</button></p>}
      {data.reversedBy.length > 0 && <p>{m('reversedBy')}: {data.reversedBy.map((r) => <button key={r.ref} type="button" className="mp-link" onClick={() => onOpen(r.ref)}>{r.ref}</button>)}</p>}
      {data.outcomeAfter && <p className="mp-dim">{m('outcomeAfter')}: {data.outcomeAfter.ref} · {data.outcomeAfter.approval} % · {data.outcomeAfter.budget} €</p>}
    </section>
  )
}

interface ModData {
  reports: { id: string; category: IssueCategory; district: string; status: string; votes: number; hidden: boolean; flags: number; note: string | null; noteReview: string | null; author: { id: string; nick: string } | null }[]
  comments: { surveyId: string; index: number; comment: string; review: string }[]
  players: { id: string; nick: string; status: string; strikes: number; online: boolean }[]
  log: { at: number; staff_id: string; action: string; target: string | null; reason: string | null }[]
  chat: { seq: number; at: number; nick: string; text: string; hidden: boolean; flags: number; author: { id: string; nick: string } }[]
}

function Moderation({ call }: { call: Call }) {
  const { m, t, errorText } = useMpText()
  const { data, reload, problem } = useLoad(() => call<ModData>('GET', '/moderation'), [call])
  const [note, setNote] = useState<string | null>(null)
  const step = async (body: Record<string, unknown>) => {
    try {
      await call('POST', '/moderate', body)
      reload()
    } catch (err) {
      setNote(errorText(err instanceof ApiError ? err.code : 'server'))
    }
  }
  if (problem) return <p className="mp-error">{problem}</p>
  if (!data) return <p className="mp-dim">…</p>
  return (
    <div className="mp-grid">
      {note && <p className="mp-error">{note}</p>}
      <section className="mp-card mp-wide">
        <h2>{m('flaggedReports')}</h2>
        <ul className="mp-list">
          {data.reports.map((r) => (
            <li key={r.id} className="mp-item">
              <div className="mp-item-main">
                <b>{t(`cat_${r.category}` as TKey)} · {t(districtName(r.district as never))}</b>
                <span className="mp-dim">⚑ {r.flags} · {r.hidden ? m('hide') : t(`status_${r.status}` as TKey)}{r.author && ` · ${r.author.nick}`}</span>
                {r.note && <q className="mp-quote">{r.note} <em>({r.noteReview})</em></q>}
              </div>
              {r.hidden
                ? <button type="button" className="mp-btn" onClick={() => step({ action: 'unhideReport', issueId: r.id })}>{m('unhide')}</button>
                : <button type="button" className="mp-btn" onClick={() => step({ action: 'hideReport', issueId: r.id })}>{m('hide')}</button>}
              {r.flags > 0 && <button type="button" className="mp-btn" onClick={() => step({ action: 'clearFlags', issueId: r.id })}>{m('clearFlags')}</button>}
              {r.note && r.noteReview === 'pending' && (
                <>
                  <button type="button" className="mp-btn mp-primary" onClick={() => step({ action: 'approveNote', issueId: r.id })}>{m('approve')}</button>
                  <button type="button" className="mp-btn" onClick={() => step({ action: 'redactNote', issueId: r.id })}>{m('redact')}</button>
                </>
              )}
              {r.author && <button type="button" className="mp-btn" onClick={() => step({ action: 'mute', playerId: r.author!.id })}>{m('mute')}</button>}
            </li>
          ))}
        </ul>
        <h2>{m('pendingComments')}</h2>
        <ul className="mp-list">
          {data.comments.map((c) => (
            <li key={`${c.surveyId}-${c.index}`} className="mp-item">
              <div className="mp-item-main"><q className="mp-quote">{c.comment}</q><span className="mp-dim">{c.surveyId} · {c.review}</span></div>
              {c.review === 'pending' && (
                <>
                  <button type="button" className="mp-btn mp-primary" onClick={() => step({ action: 'approveComment', surveyId: c.surveyId, index: c.index })}>{m('approve')}</button>
                  <button type="button" className="mp-btn" onClick={() => step({ action: 'redactComment', surveyId: c.surveyId, index: c.index })}>{m('redact')}</button>
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="mp-card">
        <h2>{m('playersList')}</h2>
        <ul className="mp-list mp-compact">
          {data.players.map((p) => (
            <li key={p.id} className="mp-item">
              <div className="mp-item-main"><b>{p.online ? '● ' : ''}{p.nick}</b><span className="mp-dim">{p.status} · {m('strikes', { n: p.strikes })}</span></div>
              {p.status === 'active' && <button type="button" className="mp-btn" onClick={() => step({ action: 'mute', playerId: p.id })}>{m('mute')}</button>}
              {p.status === 'muted' && <button type="button" className="mp-btn" onClick={() => step({ action: 'unmute', playerId: p.id })}>{m('unmute')}</button>}
              {(p.status === 'active' || p.status === 'muted') && <button type="button" className="mp-btn" onClick={() => step({ action: 'remove', playerId: p.id })}>{m('remove')}</button>}
              {p.status !== 'banned'
                ? <button type="button" className="mp-btn mp-danger" onClick={() => step({ action: 'ban', playerId: p.id })}>{m('ban')}</button>
                : <button type="button" className="mp-btn" onClick={() => step({ action: 'unban', playerId: p.id })}>{m('unban')}</button>}
            </li>
          ))}
        </ul>
      </section>
      <section className="mp-card">
        <h2>{m('tabChat')}</h2>
        <ul className="mp-list mp-compact">
          {(data.chat ?? []).map((c) => (
            <li key={c.seq} className="mp-item">
              <div className="mp-item-main"><b>{c.nick}</b><span className="mp-dim">{new Date(c.at).toLocaleString()} · ⚑ {c.flags}{c.hidden ? ` · ${m('hide')}` : ''}</span><q className="mp-quote">{c.text}</q></div>
              {c.hidden
                ? <button type="button" className="mp-btn" onClick={() => step({ action: 'unhideChat', seq: c.seq })}>{m('unhide')}</button>
                : <button type="button" className="mp-btn" onClick={() => step({ action: 'hideChat', seq: c.seq })}>{m('hide')}</button>}
              <button type="button" className="mp-btn" onClick={() => step({ action: 'mute', playerId: c.author.id })}>{m('mute')}</button>
            </li>
          ))}
        </ul>
      </section>
      <section className="mp-card">
        <h2>{m('modLog')}</h2>
        <ol className="mp-log">
          {data.log.map((l, i) => <li key={i}><span className="mp-dim">{new Date(l.at).toLocaleString()}</span> <b>{l.action}</b> {l.reason && <q>{l.reason}</q>}</li>)}
        </ol>
      </section>
    </div>
  )
}

function FullBriefing({ call }: { call: Call }) {
  const { m, lang } = useMpText()
  return <div className="mp-grid"><ReportCard request={() => call<CityReport>('POST', '/report', { lang })} /><BriefingCard title={m('briefingFull')} request={() => call<Briefing>('POST', '/briefing', { lang })} /></div>
}

function Export({ session }: { session: AdminSession }) {
  const { m, errorText } = useMpText()
  const [problem, setProblem] = useState<string | null>(null)
  const download = async () => {
    try {
      // The export needs the session header, so it is fetched and saved rather than linked.
      const response = await fetch('/api/admin/export', { headers: { Authorization: `Bearer ${session.token}` } })
      if (!response.ok) throw new ApiError(response.status === 401 ? 'unauthorized' : 'server', response.status)
      const blob = await response.blob()
      const name = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1] ?? 'dobrich-recap.json'
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = name
      a.click()
      URL.revokeObjectURL(a.href)
    } catch (err) {
      setProblem(errorText(err instanceof ApiError ? err.code : 'server'))
    }
  }
  return (
    <section className="mp-card">
      <h2>{m('adminExport')}</h2>
      <p className="mp-dim">{m('exportNote')}</p>
      {problem && <p className="mp-error">{problem}</p>}
      <button type="button" className="mp-btn mp-primary" onClick={download}>{m('exportAll')}</button>
    </section>
  )
}

function Staff({ call }: { call: Call }) {
  const { m } = useMpText()
  const { data, reload } = useLoad(() => call<{ staff: { id: string; label: string; disabled: number }[] }>('GET', '/staff'), [call])
  const [label, setLabel] = useState('')
  const [key, setKey] = useState<string | null>(null)
  const create = async (e: FormEvent) => {
    e.preventDefault()
    const made = await call<{ key: string }>('POST', '/staff', { action: 'create', label })
    setKey(made.key)
    setLabel('')
    reload()
  }
  return (
    <section className="mp-card">
      <h2>{m('adminStaff')}</h2>
      <p className="mp-dim">{m('staffNote')}</p>
      <form className="mp-row" onSubmit={create}>
        <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={m('staffLabel')} maxLength={60} required />
        <button type="submit" className="mp-btn mp-primary">{m('staffCreate')}</button>
      </form>
      {key && <p className="mp-banner">{m('staffKeyOnce')} <code>{key}</code></p>}
      <ul className="mp-list mp-compact">
        {data?.staff.map((s) => (
          <li key={s.id} className="mp-item">
            <div className="mp-item-main"><b>{s.label}</b></div>
            <button type="button" className="mp-btn" onClick={async () => (await call('POST', '/staff', { action: s.disabled ? 'enable' : 'disable', id: s.id }), reload())}>
              {s.disabled ? m('enable') : m('disable')}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Settings({ call }: { call: Call }) {
  const { m, errorText } = useMpText()
  const { data, reload } = useLoad(() => call<{ config: MpConfig } & Pick<OverviewData, 'gemini' | 'dobri'>>('GET', '/overview'), [call])
  const [draft, setDraft] = useState<Partial<MpConfig>>({})
  const [note, setNote] = useState<string | null>(null)
  const [model, setModel] = useState<string>()
  const [modelNote, setModelNote] = useState<string | null>(null)
  const [savingModel, setSavingModel] = useState(false)
  const [provider, setProvider] = useState<string>()
  const [providerNote, setProviderNote] = useState<string | null>(null)
  const [savingProvider, setSavingProvider] = useState(false)
  if (!data) return null
  const keys: (keyof MpConfig)[] = ['minPlayers', 'electionSeconds', 'mayorTimeoutSeconds', 'handoverSeconds', 'minVoteSeconds', 'reportsPerWeek', 'aiCandidate', 'aiWeekSeconds']
  const save = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await call('POST', '/config', draft)
      setNote('✓')
      setDraft({})
      reload()
    } catch (err) {
      setNote(errorText(err instanceof ApiError ? err.code : 'server'))
    }
  }
  const saveModel = async (e: FormEvent) => {
    e.preventDefault()
    setSavingModel(true)
    setModelNote(null)
    try {
      await call('POST', '/gemini-model', { model: model ?? data.gemini.override })
      setModelNote('✓')
      reload()
    } catch (err) {
      setModelNote(errorText(err instanceof ApiError ? err.code : 'server'))
    } finally {
      setSavingModel(false)
    }
  }
  const saveProvider = async (e: FormEvent) => {
    e.preventDefault()
    setSavingProvider(true)
    setProviderNote(null)
    try {
      await call('POST', '/dobri-provider', { provider: provider ?? data.dobri.provider })
      setProviderNote('✓')
      reload()
    } catch (err) {
      setProviderNote(errorText(err instanceof ApiError ? err.code : 'server'))
    } finally {
      setSavingProvider(false)
    }
  }
  return (
    <>
    <form className="mp-card" onSubmit={saveProvider}>
      <h2>{m('dobriProvider')}</h2>
      <label className="mp-field">
        <span>{m('dobriProvider')}</span>
        <select value={provider ?? data.dobri.provider} disabled={savingProvider} onChange={(e) => setProvider(e.target.value)}>
          <option value="auto">{m('dobriProviderAuto')}</option>
          <option value="haiku" disabled={!data.dobri.openRouterConfigured}>Claude Haiku</option>
          <option value="deepseek" disabled={!data.dobri.openRouterConfigured}>DeepSeek</option>
        </select>
      </label>
      <p className="mp-dim">{m(data.dobri.openRouterConfigured ? 'dobriProviderHint' : 'dobriProviderMissing')}</p>
      {providerNote && <p className="mp-note" role="status">{providerNote}</p>}
      <button type="submit" className="mp-btn mp-primary" disabled={savingProvider}>{m('save')}</button>
    </form>
    <form className="mp-card" onSubmit={saveModel}>
      <h2>{m('geminiModel')}</h2>
      <label className="mp-field">
        <span>{m('geminiPreferredModel')}</span>
        <input value={model ?? data.gemini.override} placeholder={data.gemini.model} maxLength={86} spellCheck={false} autoComplete="off" disabled={savingModel} onChange={(e) => setModel(e.target.value)} />
        <small>{m('geminiModelHint')}</small>
      </label>
      <p className="mp-dim">{m('geminiModelOrder', { models: data.gemini.models.join(' → ') })}</p>
      {modelNote && <p className="mp-note" role="status">{modelNote}</p>}
      <button type="submit" className="mp-btn mp-primary" disabled={savingModel}>{m('save')}</button>
    </form>
    <form className="mp-card" onSubmit={save}>
      <h2>{m('adminSettings')}</h2>
      <p className="mp-dim">{m('settingsNote')}</p>
      {keys.map((k) => (
        <label key={k} className="mp-field mp-inline">
          <span>{m(`cfg_${k}`)}</span>
          <input type="number" min={0} value={draft[k] ?? data.config[k]} onChange={(e) => setDraft({ ...draft, [k]: Number(e.target.value) })} />
        </label>
      ))}
      {note && <p className="mp-note">{note}</p>}
      <button type="submit" className="mp-btn mp-primary">{m('save')}</button>
    </form>
    </>
  )
}
