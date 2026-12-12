import { useEffect, useState } from 'react'
import { districtName } from '../game/districts'
import { euro, MAYOR_KINDS } from '../game/mayor'
import type { TKey } from '../i18n'
import { NewsArt } from '../news/NewsArt'
import type { NewsKind } from '../news/news'
import { api, ApiError } from './client'
import type { Paper, PaperEdition, PaperStory } from './protocol'
import { useMpText } from './text'

// The weekly front page of "Пулсът на Добрич": written by the game from the week's events, or by
// Gemini when the mayor asks (then cached for everyone).

const FALLOUT_NEWS: Record<string, string> = {
  envelope: 'falloutEnvelope', cheapAsphalt: 'falloutAsphalt', cousin: 'falloutCousin', fireworks: 'falloutFireworks', statue: 'falloutStatue',
}

const DRAWN = new Set<string>(['welcome', 'briefing', 'ice', 'snow', 'rain', 'storm', 'fixed', 'progress', 'trending', 'milestone', ...MAYOR_KINDS])

/** The drawn illustration that fits the lead story (one the news art knows how to draw). */
function artFor(story: PaperStory): NewsKind {
  const kind = pickArt(story)
  return (DRAWN.has(kind) ? kind : 'week') as NewsKind
}

function pickArt(story: PaperStory): string {
  switch (story.kind) {
    case 'repairs':
    case 'repairStarted':
      return 'fixed'
    case 'event':
    case 'newEvent':
      return story.event as NewsKind
    case 'weather':
      return (story.weather === 'heat' ? 'week' : story.weather === 'ice' ? 'ice' : story.weather) as NewsKind
    case 'fallout':
      return (FALLOUT_NEWS[story.fallout] ?? 'impeached') as NewsKind
    case 'approval':
      return 'trending'
    case 'debate':
      return 'milestone'
    case 'termEnd':
      return story.impeached ? 'impeached' : 'term'
    default:
      return 'briefing'
  }
}

export function useStoryText() {
  const { m, t, lang } = useMpText()
  const title = (key: string) => t(`news_${key}_title` as TKey) ?? key
  return (story: PaperStory): { headline: string; body: string } => {
    switch (story.kind) {
      case 'repairs':
        return { headline: m('paper_h_repairs', { count: story.count }), body: m('paper_b_repairs', { cats: story.categories.map((c) => t(`cat_${c}` as TKey)).join(', ') }) }
      case 'repairStarted':
        return { headline: m('paper_h_repairStarted', { cat: t(`cat_${story.category}` as TKey), district: t(districtName(story.district)) }), body: m('paper_b_repairStarted') }
      case 'event':
        return { headline: m('paper_h_event', { event: title(story.event), choice: story.choice.toUpperCase() }), body: m('paper_b_event', { a: story.a, b: story.b }) }
      case 'newEvent':
        return { headline: m('paper_h_newEvent', { event: title(story.event) }), body: m('paper_b_newEvent') }
      case 'weather':
        return { headline: m(`paper_h_weather_${story.weather === 'calm' ? 'rain' : story.weather}`), body: m('paper_b_weather', { reports: story.reports, cost: euro(story.cost, lang) }) }
      case 'fallout':
        return { headline: m('paper_h_fallout', { what: title(FALLOUT_NEWS[story.fallout] ?? story.fallout) }), body: m('paper_b_fallout') }
      case 'approval':
        return { headline: m(story.to >= story.from ? 'paper_h_approvalUp' : 'paper_h_approvalDown', { to: story.to }), body: m('paper_b_approval', { from: story.from, to: story.to }) }
      case 'debate':
        return { headline: story.area ? m('paper_h_debate', { area: m(`area_${story.area}`) }) : m('paper_h_debateNone'), body: m(story.area ? 'paper_b_debate' : 'paper_b_debateNone') }
      case 'policy':
        return { headline: m(story.on ? 'paper_h_policyOn' : 'paper_h_policyOff', { policy: t(`policy_${story.policy}_name` as TKey) }), body: m('paper_b_policy') }
      case 'termEnd':
        return { headline: story.impeached ? m('paper_h_impeached') : m('paper_h_termEnd', { grade: t(story.grade as TKey) }), body: m('paper_b_termEnd', { approval: story.approval }) }
      default:
        return { headline: m('paper_h_quiet'), body: m('paper_b_quiet') }
    }
  }
}

export function Newspaper({ paper, token, canAskAi, compact = false }: { paper: Paper; token: string | null; canAskAi: boolean; compact?: boolean }) {
  const { m, lang } = useMpText()
  const storyText = useStoryText()
  const [edition, setEdition] = useState<PaperEdition | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  // A Gemini edition someone already asked for is shown to everyone.
  useEffect(() => {
    let active = true
    setEdition(null)
    void api<{ edition: PaperEdition | null }>('GET', `/api/mp/paper?id=${encodeURIComponent(paper.id)}&lang=${lang}`)
      .then((r) => { if (active) setEdition(r.edition) })
      .catch(() => {})
    return () => { active = false }
  }, [paper.id, lang])

  const askAi = async () => {
    setBusy(true)
    setProblem(null)
    try {
      const r = await api<{ edition: PaperEdition }>('POST', '/api/mp/paper', { token, body: { id: paper.id, lang } })
      setEdition(r.edition)
    } catch (err) {
      setProblem(err instanceof ApiError && err.code === 'notConfigured' ? m('notice_noKey') : m('paper_aiFail'))
    } finally {
      setBusy(false)
    }
  }

  const lead = storyText(paper.lead)
  const stories = edition
    ? edition.stories.map((s) => ({ headline: s.title, body: s.text }))
    : paper.stories.map(storyText)
  const n = paper.numbers

  return (
    <article className={`paper ${compact ? 'paper-compact' : ''}`} lang={lang}>
      <header className="paper-mast">
        <span className="paper-mast-side">{m('paper_dateline', { term: paper.term, week: paper.week })}</span>
        <h1 className="paper-title">{m('paper_masthead')}</h1>
        <span className="paper-mast-side">{paper.mayor ? `${paper.mayor.ai ? '🤖 ' : ''}${m('paper_mayor', { nick: paper.mayor.nick })}` : ''}</span>
      </header>
      <div className="paper-rule" />
      <section className="paper-lead">
        <div className="paper-art"><NewsArt kind={artFor(paper.lead)} /></div>
        <div>
          <h2 className="paper-headline">{edition?.headline || lead.headline}</h2>
          <p className="paper-subhead">{edition?.subhead || lead.body}</p>
          {edition?.quote && <blockquote className="paper-quote">„{edition.quote.text}“ <cite>— {edition.quote.who}</cite></blockquote>}
        </div>
      </section>
      {!compact && (
        <div className="paper-columns">
          {stories.map((s, i) => (
            <section key={i} className="paper-story">
              <h3>{s.headline}</h3>
              <p>{s.body}</p>
            </section>
          ))}
          <aside className="paper-box">
            <h3>{m('paper_numbers')}</h3>
            <dl>
              <dt>{m('approval')}</dt><dd>{n.approvalBefore} % → {n.approvalAfter} %</dd>
              <dt>{m('budget')}</dt><dd>{euro(n.budgetBefore, lang)} → {euro(n.budgetAfter, lang)}</dd>
              <dt>{m('paper_repairs')}</dt><dd>{n.repairsFinished}</dd>
              <dt>{m('paper_newReports')}</dt><dd>{n.newReports}</dd>
              <dt>{m(`season_${paper.weather.season}`)}</dt><dd>{m(`weather_${paper.weather.kind}`)}{paper.weather.temperature !== null ? ` · ${paper.weather.temperature}°C` : ''}</dd>
            </dl>
          </aside>
        </div>
      )}
      <footer className="paper-foot">
        <span>{edition ? `${m('paper_ai')} · ${edition.model}` : m('paper_sim')}</span>
        {!edition && canAskAi && !compact && (
          <button type="button" className="paper-ai" disabled={busy} onClick={askAi}>{busy ? m('paper_aiWriting') : `✨ ${m('paper_aiAsk')}`}</button>
        )}
        {problem && <span className="paper-problem">{problem}</span>}
      </footer>
    </article>
  )
}
