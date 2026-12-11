import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { euro } from '../game/mayor'
import type { Issue } from '../types'
import { leaveToMenu, useChat, useCity } from './client'
import { joinUrl, Qr } from './Qr'
import { Newspaper } from './Newspaper'
import { useCinemaPlans } from './cinema'
import { useGameFilms } from '../cinema/films'
import type { CinematicPlan } from './Cinematic'
import { useMpText } from './text'
import { setMusicScene, startGameMusic } from '../game/musicPlayer'
import { useDevMode } from '../dev/devMode'
import { DevPanel } from '../dev/DevPanel'
import './mp.css'

// The room screen (#live): the shared city on a projector while people play on their phones.
// Read-only: the 3D map, a QR code to join, the election, the votes, the latest decisions and the chat.

const MpMap = lazy(() => import('./MpMap'))
const noop = () => {}
const run = async () => null

export default function LiveApp() {
  const { m, lang, kindName, issueTitle } = useMpText()
  const { view } = useCity(null, noop)
  const chat = useChat(null, view?.chatSeq ?? 0)
  const musicScene = view?.phase === 'election' ? 'vote-count' : 'shared-city'
  useEffect(() => setMusicScene(musicScene), [musicScene])
  // Browsers start sound only after a click: the first one on this screen starts the music.
  useEffect(() => {
    const start = () => startGameMusic()
    window.addEventListener('pointerdown', start, { once: true })
    return () => window.removeEventListener('pointerdown', start)
  }, [])
  // The room screen plays the films by itself: a new mayor, every week, and the whole term.
  const plans = useCinemaPlans()
  const films = useGameFilms()
  const [queue, setQueue] = useState<CinematicPlan[]>([])
  // Meetings, events and protests of the shared city, as films on the room screen.
  const seenLog = useRef<string | null>(null)
  useEffect(() => {
    if (!view) return
    const newest = view.log[0]?.ref ?? null
    if (seenLog.current !== null && newest !== seenLog.current) {
      const at = view.log.findIndex((d) => d.ref === seenLog.current)
      const fresh = view.log.slice(0, at === -1 ? 3 : at).reverse()
      const next: CinematicPlan[] = []
      for (const d of fresh) {
        const s = d.summary as { action?: string; event?: string; policy?: string; category?: string; district?: string }
        const plan = d.kind === 'mayor.action' && s.action ? films({ kind: 'action', action: s.action as never })
          : d.kind === 'mayor.policy_on' && s.policy ? films({ kind: 'policy', policy: s.policy as never, on: true })
          : d.kind === 'mayor.repair' && s.category ? (() => {
              const issue = view.issues.find((i) => i.id === (d.summary as { issueId?: string }).issueId)
              return issue ? films({ kind: 'repair', category: issue.category, lat: issue.lat, lon: issue.lon, district: issue.district }) : null
            })()
          : null
        if (plan) next.push(plan)
      }
      if (next.length) setQueue((q) => [...q, ...next].slice(0, 4))
    }
    seenLog.current = newest
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.log])
  const seenEvent = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    const pending = view?.game.pending ?? null
    const key = pending ? `${view?.game.term}-${view?.game.week}-${pending.kind}` : null
    if (seenEvent.current !== undefined && key && key !== seenEvent.current && pending) {
      const plan = films({ kind: 'event', event: pending.kind, district: pending.district })
      if (plan) setQueue((q) => [...q, plan].slice(0, 4))
    }
    seenEvent.current = key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.game.pending])
  const devMode = useDevMode()
  const seen = useRef<{ paper?: string; election?: string; term?: number } | null>(null)
  useEffect(() => {
    if (!view) return
    const paper = view.papers[0]?.id
    const reveal = plans.electionReveal(view)
    const term = view.phase === 'termEnd' ? view.recaps[0]?.term : undefined
    if (seen.current) {
      const next: CinematicPlan[] = []
      if (reveal && reveal.id !== seen.current.election && view.phase === 'governing') next.push(reveal)
      if (paper && paper !== seen.current.paper) next.push(plans.weekRecap(view.papers[0]))
      if (term && term !== seen.current.term) {
        const film = plans.termReplay(view)
        if (film) next.push(film)
      }
      if (next.length) setQueue((q) => [...q, ...next].slice(0, 4))
    }
    seen.current = { paper, election: reveal?.id, term }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.papers, view?.lastElection, view?.phase])
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])

  if (!view) return <div className="mp-root mp-live"><p className="mp-dim" style={{ margin: 'auto' }}>{m('reconnecting')}</p></div>
  const left = (at: number) => Math.max(0, Math.ceil((at - Date.now()) / 1000))
  const nameOf = (id: string) => {
    const issue = view.issues.find((i) => i.id === id)
    return issue ? issueTitle(issue as unknown as Issue) : id
  }
  const priority = view.ballot?.priority.slice(0, 5) ?? []
  const maxPriority = Math.max(1, ...priority.map((p) => p.votes))
  const election = view.election
  const maxBallots = Math.max(1, ...(election?.candidates.map((c) => c.votes) ?? [1]))

  return (
    <div className="mp-root mp-live">
      <header className="mp-top">
        <button type="button" className="mp-link" onClick={leaveToMenu}>← {m('back')}</button>
        <h1 className="mp-title">{m('title')}</h1>
        <span className="mp-sim">{m('simulation')}</span>
        <span className="mp-spacer" />
        <span className="mp-live-big">{m('weekOf', { week: view.game.week, weeks: view.game.weeks })}</span>
        <span className="mp-live-big">{euro(view.game.budget, lang)}</span>
        <span className="mp-live-big">{m('approval')} {view.game.approval} %</span>
        <span className="mp-dim">{m('online', { n: view.online })}</span>
      </header>
      <div className="mp-live-grid">
        <div className="mp-live-map">
          <Suspense fallback={null}><MpMap view={view} pending run={run} cinema={queue[0] ?? null} onCinemaDone={() => setQueue((q) => q.slice(1))} /></Suspense>
        </div>
        <aside className="mp-live-side">
          <section className="mp-card mp-live-join">
            <Qr text={joinUrl()} label={m('inviteTitle')} size={170} />
            <div>
              <h2>{m('liveJoin')}</h2>
              <code>{joinUrl()}</code>
            </div>
          </section>

          <section className="mp-card">
            <h2>{m(`phase_${view.phase}` as 'phase_governing')}</h2>
            {view.mayor && <p className="mp-live-big">{view.ai.isMayor ? '🤖 ' : ''}{m('mayorIs', { nick: view.mayor.nick })}</p>}
            {view.phase === 'nominating' && (
              <p className="mp-dim">
                {view.candidates.length ? view.candidates.map((c) => c.nick).join(', ') : m('noCandidates')} · {m('electionWaiting', { online: view.online, n: view.config.minPlayers })}
              </p>
            )}
            {election && (
              <>
                <p className="mp-dim">{election.round > 1 && `${m('runoff')} · `}{m('electionCloses', { s: left(election.closesAt) })} · {m('ballots', { n: election.ballots })}</p>
                <ul className="mp-bars mp-live-bars">
                  {election.candidates.map((c) => (
                    <li key={c.id}><span>{c.nick}</span><span className="mp-bar"><i style={{ width: `${(c.votes / maxBallots) * 100}%` }} /></span><b>{c.votes}</b></li>
                  ))}
                </ul>
              </>
            )}
          </section>

          <section className="mp-card">
            <h2>{m('priorityTitle')}</h2>
            {priority.length ? (
              <ul className="mp-bars mp-live-bars">
                {priority.map((p) => (
                  <li key={p.issueId}><span>{nameOf(p.issueId)}</span><span className="mp-bar"><i style={{ width: `${(p.votes / maxPriority) * 100}%` }} /></span><b>{p.votes}</b></li>
                ))}
              </ul>
            ) : <p className="mp-dim">{m('liveWaiting')}</p>}
            {view.debate.open && view.debate.voters > 0 && <p className="mp-note">{m('debateTitle')} · {m('debateVoters', { n: view.debate.voters })}</p>}
          </section>

          {view.papers[0] && <Newspaper paper={view.papers[0]} token={null} canAskAi={false} compact />}

          <section className="mp-card">
            <h2>{m('liveFeed')}</h2>
            <ol className="mp-log">
              {view.log.slice(0, 6).map((d) => (
                <li key={d.ref}><span className="mp-ref">{d.ref}</span><b>{kindName(d.kind)}</b>{d.reason && <q className="mp-quote">{d.reasonI18n?.[lang] ?? d.reason}</q>}</li>
              ))}
            </ol>
          </section>

          <section className="mp-card">
            <h2>{m('tabChat')}</h2>
            <ol className="mp-chat-list">
              {chat.messages.slice(-6).map((msg) => <li key={msg.seq}><b>{msg.nick}</b> <span>{msg.text}</span></li>)}
              {!chat.messages.length && <li className="mp-dim">{m('chatEmpty')}</li>}
            </ol>
          </section>
          <p className="mp-note">{m('simulationNote')} · {m(`season_${view.season}`)}{view.weather && ` · ${m(`weather_${view.weather.kind}`)} ${view.weather.temperature}°C`}</p>
        </aside>
      </div>
      {devMode && <DevPanel title="Room screen" info={`rev ${view.revision} · ${view.phase} · films queued ${queue.length}`} actions={[
        { label: 'film: election', run: () => { const f = plans.electionReveal(view); if (f) setQueue((q) => [...q, f]) } },
        { label: 'film: week', run: () => view.papers[0] && setQueue((q) => [...q, plans.weekRecap(view.papers[0])]) },
        { label: 'film: term', run: () => { const f = plans.termReplay(view); if (f) setQueue((q) => [...q, f]) } },
      ]} />}
    </div>
  )
}
