import {
  BadgeCheck,
  Banknote,
  CalendarCheck,
  Crown,
  HandCoins,
  Landmark,
  PartyPopper,
  ScrollText,
  Wind,
  CloudLightning,
  CloudRain,
  HardHat,
  Newspaper,
  Snowflake,
  Sunrise,
  ThermometerSnowflake,
  Trophy,
  TrendingUp,
  Bird,
  Construction,
  Gavel,
  Handshake,
  Mail,
  Megaphone,
  Siren,
  Sparkles,
  Trash2,
  Trees,
  type LucideIcon,
} from 'lucide-react'
import { euro } from '../game/mayor'
import { useLang, type TKey } from '../i18n'
import type { Issue } from '../types'
import { BODY_KEYS, TITLE_KEYS, type NewsItem, type NewsKind } from './news'

export const NEWS_ICONS: Record<NewsKind, LucideIcon> = {
  welcome: Sunrise,
  briefing: Newspaper,
  ice: ThermometerSnowflake,
  snow: Snowflake,
  rain: CloudRain,
  storm: CloudLightning,
  fixed: BadgeCheck,
  progress: HardHat,
  trending: TrendingUp,
  milestone: Trophy,
  mayorIntro: Landmark,
  levelUp: Trophy,
  week: CalendarCheck,
  term: Crown,
  subsidy: Banknote,
  stormDamage: Wind,
  festival: PartyPopper,
  petition: ScrollText,
  frost: ThermometerSnowflake,
  donor: HandCoins,
  envelope: Mail,
  statue: Crown,
  cheapAsphalt: Construction,
  fireworks: Sparkles,
  parkSale: Trees,
  cousin: Handshake,
  protest: Megaphone,
  falloutEnvelope: Siren,
  falloutAsphalt: Construction,
  falloutCousin: Siren,
  falloutFireworks: Trash2,
  falloutStatue: Bird,
  impeached: Gavel,
}

/** Turns a news item into finished, translated texts. Shared by the pop-up and the inbox. */
export function useNewsText() {
  const { t, tf, lang, issueTitle } = useLang()

  /** "@status_fixed" -> "Решен", "#eur:1200" -> "1200 €" */
  const resolve = (text: string) => text
    .replace(/@(\w+)/g, (all, key: string) => {
      const translated = t(key as TKey)
      return typeof translated === 'string' ? translated : all
    })
    .replace(/#eur:(-?\d+)/g, (_, amount: string) => euro(Number(amount), lang))

  return (item: NewsItem, issues: Issue[]) => {
    const issue = item.issueId ? issues.find((i) => i.id === item.issueId) : undefined
    const vars: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(item.vars)) {
      vars[k] = typeof v === 'string' ? resolve(k === 'mood' || k === 'moodLoss' ? v.replace(/\s*%$/, '') : v) : v
    }
    vars.issue = issue ? shorten(issueTitle(issue), 90) : t('newsIssueUnavailable')
    if (item.kind === 'week') {
      vars.advice = issue && typeof item.vars.votes === 'number' ? tf('news_week_advice', { issue: vars.issue, votes: item.vars.votes }) : t('news_week_adviceCalm')
      vars.repairs = item.vars.done === 1 ? t('news_oneRepair') : tf('news_manyRepairs', { n: vars.done })
      vars.reports = item.vars.new === 1 ? t('news_oneReport') : tf('news_manyReports', { n: vars.new })
    }
    if (item.kind === 'term') {
      vars.problems = item.vars.fixed === 1 ? t('news_oneProblem') : tf('news_manyProblems', { n: vars.fixed })
    }
    return {
      title: tf(TITLE_KEYS[item.kind], vars),
      body: tf(BODY_KEYS[item.kind], vars),
      extra: issue && item.extra && typeof t(item.extra) === 'string' ? tf(item.extra, vars) : null,
      effects: item.effects.flatMap((e) => {
        const label = t(e.label)
        return typeof label === 'string' ? [{ key: e.label, label, value: resolve(e.value), tone: e.tone }] : []
      }),
      options: item.options.flatMap(({ label: key, hint: hintKey, action, disabledReason, risky }) => {
        const label = t(key)
        if (typeof label !== 'string' || (action.type === 'issue' && !issues.some((i) => i.id === action.issueId))) return []
        const hint = hintKey && typeof t(hintKey) === 'string' ? tf(hintKey, vars) : null
        return [{ label, hint, action, disabledReason: disabledReason ? t(disabledReason) : null, risky: Boolean(risky) }]
      }),
    }
  }
}

function shorten(text: string, max: number) {
  const characters = Array.from(text)
  return characters.length > max ? `${characters.slice(0, max - 1).join('').trimEnd()}…` : text
}
