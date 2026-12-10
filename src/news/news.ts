import type { TKey } from '../i18n'
import type { InfoView, Issue, IssueCategory } from '../types'
import type { Weather } from '../hooks/useWeather'

// City news ("dispatches") shown as event pop-ups and kept in the news inbox.
//
// A news item stores translation keys and numbers, not finished sentences,
// so it can be shown in Bulgarian or English at any time.
// In `vars` and effect values, a word like "@status_fixed" is replaced by its translation.

export type NewsKind =
  | 'welcome'
  | 'briefing'
  | 'ice'
  | 'snow'
  | 'rain'
  | 'storm'
  | 'fixed'
  | 'progress'
  | 'trending'
  | 'milestone'
  // Mayor mode
  | 'mayorIntro'
  | 'week'
  | 'term'
  | 'levelUp'
  | 'subsidy'
  | 'stormDamage'
  | 'festival'
  | 'petition'
  | 'frost'
  | 'donor'
  // Temptations and what they bring
  | 'envelope'
  | 'statue'
  | 'cheapAsphalt'
  | 'fireworks'
  | 'parkSale'
  | 'cousin'
  | 'protest'
  | 'falloutEnvelope'
  | 'falloutAsphalt'
  | 'falloutCousin'
  | 'falloutFireworks'
  | 'falloutStatue'
  | 'impeached'

/** What happens when the resident clicks a choice in the pop-up. */
export type NewsAction =
  | { type: 'close' }
  | { type: 'report'; category?: IssueCategory }
  | { type: 'view'; view: InfoView }
  | { type: 'issue'; issueId: string }
  /** A decision in Mayor mode, handled by src/game/useMayor.ts */
  | { type: 'mayor'; choice: string }

export interface NewsOption {
  label: TKey
  hint?: TKey
  action: NewsAction
  disabledReason?: TKey
  /** A tempting choice with consequences later: marked as risky */
  risky?: boolean
}

export interface NewsEffect {
  label: TKey
  value: string
  tone: 'good' | 'bad' | 'neutral'
}

export interface NewsItem {
  id: string
  kind: NewsKind
  createdAt: string
  read: boolean
  /** The report whose generated title fills {issue}. */
  issueId?: string
  vars: Record<string, string | number>
  /** An extra paragraph (translation key), e.g. the most supported issue in the briefing. */
  extra?: TKey
  effects: NewsEffect[]
  options: NewsOption[]
}

export const TITLE_KEYS: Record<NewsKind, TKey> = {
  welcome: 'news_welcome_title',
  briefing: 'news_briefing_title',
  ice: 'news_ice_title',
  snow: 'news_snow_title',
  rain: 'news_rain_title',
  storm: 'news_storm_title',
  fixed: 'news_fixed_title',
  progress: 'news_progress_title',
  trending: 'news_trending_title',
  milestone: 'news_milestone_title',
  mayorIntro: 'news_mayorIntro_title',
  levelUp: 'news_levelUp_title',
  week: 'news_week_title',
  term: 'news_term_title',
  subsidy: 'news_subsidy_title',
  stormDamage: 'news_stormDamage_title',
  festival: 'news_festival_title',
  petition: 'news_petition_title',
  frost: 'news_frost_title',
  donor: 'news_donor_title',
  envelope: 'news_envelope_title',
  statue: 'news_statue_title',
  cheapAsphalt: 'news_cheapAsphalt_title',
  fireworks: 'news_fireworks_title',
  parkSale: 'news_parkSale_title',
  cousin: 'news_cousin_title',
  protest: 'news_protest_title',
  falloutEnvelope: 'news_falloutEnvelope_title',
  falloutAsphalt: 'news_falloutAsphalt_title',
  falloutCousin: 'news_falloutCousin_title',
  falloutFireworks: 'news_falloutFireworks_title',
  falloutStatue: 'news_falloutStatue_title',
  impeached: 'news_impeached_title',
}

export const BODY_KEYS: Record<NewsKind, TKey> = {
  welcome: 'news_welcome_body',
  briefing: 'news_briefing_body',
  ice: 'news_ice_body',
  snow: 'news_snow_body',
  rain: 'news_rain_body',
  storm: 'news_storm_body',
  fixed: 'news_fixed_body',
  progress: 'news_progress_body',
  trending: 'news_trending_body',
  milestone: 'news_milestone_body',
  mayorIntro: 'news_mayorIntro_body',
  levelUp: 'news_levelUp_body',
  week: 'news_week_body',
  term: 'news_term_body',
  subsidy: 'news_subsidy_body',
  stormDamage: 'news_stormDamage_body',
  festival: 'news_festival_body',
  petition: 'news_petition_body',
  frost: 'news_frost_body',
  donor: 'news_donor_body',
  envelope: 'news_envelope_body',
  statue: 'news_statue_body',
  cheapAsphalt: 'news_cheapAsphalt_body',
  fireworks: 'news_fireworks_body',
  parkSale: 'news_parkSale_body',
  cousin: 'news_cousin_body',
  protest: 'news_protest_body',
  falloutEnvelope: 'news_falloutEnvelope_body',
  falloutAsphalt: 'news_falloutAsphalt_body',
  falloutCousin: 'news_falloutCousin_body',
  falloutFireworks: 'news_falloutFireworks_body',
  falloutStatue: 'news_falloutStatue_body',
  impeached: 'news_impeached_body',
}

/** Vote counts that make a "gaining support" story. */
export const VOTE_MILESTONES = [20, 30, 50, 100]
/** Numbers of fixed issues that make a "city milestone" story. */
export const FIXED_MILESTONES = [5, 10, 25, 50, 100, 250]

let counter = 0
function newsId(kind: NewsKind) {
  counter += 1
  return `${kind}-${Date.now().toString(36)}-${counter}`
}

export function makeNews(kind: NewsKind, rest: Partial<NewsItem>): NewsItem {
  return { id: newsId(kind), kind, createdAt: new Date().toISOString(), read: false, vars: {}, effects: [], options: [], ...rest }
}

export const closeOption = (label: TKey = 'news_opt_ok'): NewsOption => ({ label, action: { type: 'close' } })
export const showIssue = (issueId: string): NewsOption => ({ label: 'news_opt_show', hint: 'news_opt_show_hint', action: { type: 'issue', issueId } })

export function stats(issues: Issue[]) {
  const fixed = issues.filter((i) => i.status === 'fixed').length
  return { total: issues.length, fixed, open: issues.length - fixed, rate: issues.length ? Math.round((fixed / issues.length) * 100) : 0 }
}

// ---------- Stories ----------

export function welcomeNews(): NewsItem {
  return makeNews('welcome', {
    options: [
      { label: 'news_welcome_opt_report', hint: 'news_welcome_opt_report_hint', action: { type: 'report' } },
      { label: 'news_welcome_opt_issues', hint: 'news_welcome_opt_issues_hint', action: { type: 'view', view: 'issues' } },
      { label: 'news_welcome_opt_mayor', hint: 'news_welcome_opt_mayor_hint', action: { type: 'mayor', choice: 'play' } },
      closeOption('news_welcome_opt_close'),
    ],
  })
}

export interface VisitSnapshot {
  day: string
  total: number
  fixed: number
}

export function briefingNews(issues: Issue[], last: VisitSnapshot): NewsItem {
  const now = stats(issues)
  const top = issues.filter((i) => i.status !== 'fixed').sort((a, b) => b.votes - a.votes)[0]
  const newCount = Math.max(0, now.total - last.total)
  const fixedCount = Math.max(0, now.fixed - last.fixed)
  return makeNews('briefing', {
    issueId: top?.id,
    vars: { new: newCount, fixed: fixedCount, open: now.open, votes: top?.votes ?? 0 },
    extra: top ? 'news_briefing_body_top' : undefined,
    effects: [
      { label: 'effect_new', value: `+${newCount}`, tone: newCount ? 'bad' : 'neutral' },
      { label: 'effect_fixed', value: `+${fixedCount}`, tone: fixedCount ? 'good' : 'neutral' },
      { label: 'effect_open', value: String(now.open), tone: 'neutral' },
      { label: 'effect_resolved', value: `${now.rate} %`, tone: 'neutral' },
    ],
    options: [
      ...(top ? [{ label: 'news_briefing_opt_top', hint: 'news_briefing_opt_top_hint', action: { type: 'issue', issueId: top.id } } as NewsOption] : []),
      { label: 'news_welcome_opt_issues', hint: 'news_welcome_opt_issues_hint', action: { type: 'view', view: 'issues' } },
      closeOption(),
    ],
  })
}

/** A weather warning, or null when the weather is calm. */
export function weatherNews(weather: Weather): NewsItem | null {
  const { code, temperature } = weather
  if (!Number.isFinite(code) || !Number.isFinite(temperature)) return null
  let kind: NewsKind | null = null
  let category: IssueCategory = 'road'
  if (code >= 95) {
    kind = 'storm'
    category = 'greenery'
  } else if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    kind = 'snow'
  } else if ([63, 65, 66, 67, 81, 82].includes(code)) {
    kind = 'rain'
    category = 'water'
  } else if (temperature <= 1) {
    kind = 'ice'
  }
  if (!kind) return null
  const temp = `${Math.round(temperature)} °C`
  return makeNews(kind, {
    vars: { temp, cat: `@cat_${category}` },
    effects: [{ label: 'effect_temp', value: temp, tone: temperature <= 1 ? 'bad' : 'neutral' }],
    options: [
      { label: 'news_weather_opt_report', hint: 'news_weather_opt_report_hint', action: { type: 'report', category } },
      closeOption(),
    ],
  })
}

/**
 * Compares the issues before and after a change and writes stories about what happened:
 * an issue was fixed, work started, an issue reached many votes, or the city reached a milestone.
 */
export function changeNews(before: Issue[], after: Issue[]): NewsItem[] {
  const old = new Map(before.map((i) => [i.id, i]))
  const out: NewsItem[] = []
  const s0 = stats(before)
  const s1 = stats(after)

  for (const issue of after) {
    const prev = old.get(issue.id)
    if (!prev) continue
    if (prev.status !== 'fixed' && issue.status === 'fixed') {
      out.push(
        makeNews('fixed', {
          issueId: issue.id,
          vars: { votes: issue.votes },
          effects: [
            { label: 'effect_open', value: `${s0.open} → ${s1.open}`, tone: 'good' },
            { label: 'effect_fixed', value: `${s0.fixed} → ${s1.fixed}`, tone: 'good' },
            { label: 'effect_resolved', value: `${s0.rate} % → ${s1.rate} %`, tone: 'good' },
          ],
          options: [showIssue(issue.id), closeOption('news_opt_great')],
        }),
      )
    } else if (prev.status === 'new' && issue.status === 'in_progress') {
      out.push(
        makeNews('progress', {
          issueId: issue.id,
          effects: [{ label: 'status', value: '@status_new → @status_in_progress', tone: 'good' }],
          options: [showIssue(issue.id), closeOption()],
        }),
      )
    }
    const reached = VOTE_MILESTONES.find((m) => prev.votes < m && issue.votes >= m)
    if (reached && issue.status !== 'fixed') {
      out.push(
        makeNews('trending', {
          issueId: issue.id,
          vars: { votes: issue.votes },
          effects: [{ label: 'effect_votes', value: `${prev.votes} → ${issue.votes}`, tone: 'good' }],
          options: [showIssue(issue.id), closeOption()],
        }),
      )
    }
  }

  const milestone = FIXED_MILESTONES.find((m) => s0.fixed < m && s1.fixed >= m)
  if (milestone) {
    out.push(
      makeNews('milestone', {
        vars: { count: s1.fixed },
        effects: [
          { label: 'effect_fixed', value: String(s1.fixed), tone: 'good' },
          { label: 'effect_resolved', value: `${s1.rate} %`, tone: 'good' },
        ],
        options: [{ label: 'news_welcome_opt_issues', action: { type: 'view', view: 'issues' } }, closeOption('news_opt_great')],
      }),
    )
  }
  return out
}

export function snapshot(issues: Issue[], day: string): VisitSnapshot {
  const s = stats(issues)
  return { day, total: s.total, fixed: s.fixed }
}

/** Today's date in Dobrich, e.g. "2026-12-07". */
export function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Sofia' })
}
