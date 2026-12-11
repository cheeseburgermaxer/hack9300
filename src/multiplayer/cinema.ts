import { CITY } from '../config'
import { districtName } from '../game/districts'
import { euro } from '../game/mayor'
import type { TKey } from '../i18n'
import type { CinematicPlan, Shot } from './Cinematic'
import { useStoryText } from './Newspaper'
import type { CityView, Paper } from './protocol'
import { useMpText } from './text'

// The three films: the week in review, the whole term, and the election reveal. Each is a list of
// camera shots over the real city with the words to show; the Cinematic component plays them.

const wide = (bearing: number, extra: Partial<Shot> = {}): Shot => ({
  center: CITY.center, zoom: 14.3, pitch: 52, bearing, hold: 1800, orbit: 18, ...extra,
})

export function useCinemaPlans() {
  const { m, t, lang } = useMpText()
  const story = useStoryText()

  const spotShots = (paper: Paper, max: number, kicker?: string): Shot[] =>
    (paper.spots ?? []).slice(0, max).map((spot, i) => ({
      center: [spot.lon, spot.lat],
      zoom: 17.3,
      pitch: 70,
      bearing: -40 + i * 55,
      hold: 2000,
      orbit: 28,
      kicker: kicker ?? m(spot.kind === 'fixed' ? 'cine_fixed' : 'cine_started'),
      title: t(`cat_${spot.category}` as TKey),
      subtitle: t(districtName(spot.district)),
      tone: spot.kind === 'fixed' ? 'gold' : 'blue',
      sound: i % 2 ? 'whoosh' : 'hit',
    }))

  const weekRecap = (paper: Paper): CinematicPlan => {
    const lead = story(paper.lead)
    const n = paper.numbers
    const up = n.approvalAfter >= n.approvalBefore
    return {
      id: `week-${paper.id}`,
      time: 'dusk',
      shots: [
        wide(-24, { kicker: m('paper_masthead'), title: m('cine_week', { week: paper.week }), subtitle: lead.headline, card: true, sound: 'braam', hold: 2200 }),
        ...spotShots(paper, 4),
        wide(20, {
          zoom: 14.8, pitch: 62, hold: 2600, orbit: 40, card: true, sound: 'drum',
          kicker: m('cine_after', { week: paper.week }),
          title: m('cine_approval', { a: n.approvalAfter }),
          subtitle: `${n.approvalBefore} % → ${n.approvalAfter} % · ${m('budget')} ${euro(n.budgetAfter, lang)}`,
          tone: up ? 'gold' : 'red',
        }),
      ],
    }
  }

  const termReplay = (view: CityView): CinematicPlan | null => {
    const recap = view.recaps[0]
    const term = recap?.term ?? view.game.term
    const papers = view.papers.filter((p) => p.term === term).slice().reverse()
    if (!papers.length) return null
    const weeks: Shot[] = papers.flatMap((p) => {
      const first = spotShots(p, 1, m('cine_week', { week: p.week }))[0]
      const lead = story(p.lead)
      return first ? [{ ...first, title: lead.headline, subtitle: `${t(`cat_${p.spots![0].category}` as TKey)} · ${t(districtName(p.spots![0].district))}`, hold: 1500 }] : []
    }).slice(-8)
    const approval = recap?.approval ?? view.game.approval
    return {
      id: `term-${term}`,
      time: 'dusk',
      shots: [
        wide(-30, { zoom: 13.8, pitch: 45, kicker: m('cine_termKicker', { term }), title: m('cine_termTitle'), subtitle: m('paper_masthead'), card: true, sound: 'braam', hold: 2400 }),
        ...weeks,
        wide(0, {
          zoom: 15, pitch: 66, hold: 3400, orbit: 70, card: true, sound: 'hit',
          kicker: m('termOver', { term }),
          title: recap ? t(recap.grade as TKey) : m('cine_approval', { a: approval }),
          subtitle: recap ? `${m('cine_approval', { a: approval })} · ${m('paper_repairs')}: ${recap.repairs}` : undefined,
          tone: approval >= 50 ? 'gold' : 'red',
        }),
      ],
    }
  }

  const electionReveal = (view: CityView): CinematicPlan | null => {
    const result = view.lastElection
    if (!result?.winner) return null
    const ai = result.winner.id === view.ai.id
    const votes = result.totals.find((c) => c.id === result.winner!.id)?.votes ?? 0
    return {
      id: `election-${result.winner.id}-${result.totals.map((c) => c.votes).join('-')}`,
      time: 'night',
      shots: [
        wide(-60, { zoom: 13.4, pitch: 38, hold: 1300, orbit: 12, card: true, sound: 'braam', kicker: m('paper_masthead'), title: m('cine_electionOver'), tone: 'white' }),
        {
          center: CITY.center, zoom: 16.9, pitch: 74, bearing: 30, hold: 3600, orbit: 75, card: true, sound: 'hit',
          kicker: m('cine_newMayor'),
          title: `${ai ? '🤖 ' : ''}${result.winner.nick}`,
          subtitle: m('cine_votes', { n: votes }),
          tone: ai ? 'blue' : 'gold',
        },
      ],
    }
  }

  return { weekRecap, termReplay, electionReveal }
}
