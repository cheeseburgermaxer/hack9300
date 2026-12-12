import { CITY } from '../config'
import { districtCentre, districtName } from '../game/districts'
import { useLang, type TKey } from '../i18n'
import type { CinematicPlan, Shot } from '../multiplayer/Cinematic'
import type { EffectKind } from '../multiplayer/CineEffect'
import type { PropKind } from './three/mapProps'
import type { CinemaCue } from './cues'

// Shot lists for the game's moments. Each film is short (one or two shots) so play keeps moving;
// the big ones (protests, scandals, storms) get a dramatic opening card.

const TOWN_HALL: [number, number] = [27.827274, 43.568324]

const W = {
  bg: {
    protest: 'Протест', meeting: 'Кабинетът на кмета', event: 'Градско събитие', scandal: 'Скандал', repair: 'Ремонтът започва',
    urgent: 'Спешен ремонт', done: 'Ремонтите са готови', policy: 'Нова политика', policyOff: 'Политиката спира', level: 'Ново ниво',
    chants: ['Оставка!', 'Искаме ремонт!', 'Добрич заслужава повече!', 'Чуйте ни!'],
    stamps: { fireDeputy: 'Уволнен', openBooks: 'Прозрачно', dirt: 'Компромат', scandal: 'Скандал', parkSale: 'Продаден', cousin: 'Връзки' },
    finished: (n: number) => `${n} готови`,
    decision: 'Решението на кмета', weekKicker: 'Седмицата приключи', week: (n: number) => `Седмица ${n}`, weekSub: (a: number, b: string) => `Одобрение ${a}% · Бюджет ${b}`,
    term: (n: number) => `Мандат ${n}`, termSub: 'Нов бюджет, същият град', termKicker: 'Започва', goal: 'Целта на съвета е изпълнена', goalKicker: 'Общинският съвет',
  },
  en: {
    protest: 'Protest', meeting: "The mayor's office", event: 'City event', scandal: 'Scandal', repair: 'Repair begins',
    urgent: 'Urgent repair', done: 'Repairs finished', policy: 'New policy', policyOff: 'Policy ends', level: 'New level',
    chants: ['Resign!', 'Fix our streets!', 'Dobrich deserves better!', 'Hear us!'],
    stamps: { fireDeputy: 'Fired', openBooks: 'Open books', dirt: 'Dirt', scandal: 'Scandal', parkSale: 'Sold', cousin: 'Nepotism' },
    finished: (n: number) => `${n} finished`,
    decision: "The mayor's decision", weekKicker: 'The week is over', week: (n: number) => `Week ${n}`, weekSub: (a: number, b: string) => `Approval ${a}% · Budget ${b}`,
    term: (n: number) => `Term ${n}`, termSub: 'A new budget, the same city', termKicker: 'Begins', goal: "The council's goal is met", goalKicker: 'The city council',
  },
}

/** Each meeting, shown on the map: at the town hall square, or where it happens in the city. */
const ACTION_FX: Record<string, { prop: PropKind; at?: 'city'; tone?: Shot['tone']; time?: CinematicPlan['time'] }> = {
  press: { prop: 'flashes' },
  townHall: { prop: 'voting' },
  gala: { prop: 'fireworks', time: 'night' },
  councilDinner: { prop: 'money', tone: 'red', time: 'night' },
  lobby: { prop: 'money' },
  volunteers: { prop: 'volunteers', at: 'city', time: 'day' },
  openBooks: { prop: 'flashes', tone: 'blue' },
  ribbon: { prop: 'ribbon', at: 'city', time: 'day' },
  emergencyFee: { prop: 'money', tone: 'red' },
  staffBonus: { prop: 'money' },
  overtime: { prop: 'construction', at: 'city', time: 'day' },
  dirt: { prop: 'flashes', tone: 'red', time: 'night' },
  fireDeputy: { prop: 'flashes', tone: 'red' },
}

const EVENT_FX: Record<string, { effect?: EffectKind; stamp?: keyof typeof W.bg.stamps; tone?: Shot['tone']; time?: CinematicPlan['time'] }> = {
  subsidy: { effect: 'money' },
  donor: { effect: 'money' },
  stormDamage: { effect: 'lightning', tone: 'blue', time: 'night' },
  frost: { effect: 'snow', tone: 'blue', time: 'dawn' },
  festival: { effect: 'fireworks', time: 'night' },
  fireworks: { effect: 'fireworks', time: 'night', tone: 'red' },
  petition: { effect: 'flashes' },
  envelope: { effect: 'money', tone: 'red', time: 'night' },
  statue: { effect: 'flashes' },
  cheapAsphalt: { effect: 'construction', tone: 'red' },
  parkSale: { effect: 'stamp', stamp: 'parkSale', tone: 'red' },
  cousin: { effect: 'stamp', stamp: 'cousin', tone: 'red' },
}

/** What each answer to a city event looks like: a 3D prop on the map, or a room. */
type Look = { prop?: PropKind; at?: 'hall' | 'city' | 'district'; tone?: Shot['tone']; time?: CinematicPlan['time'] }
const CHOICE_FX: Record<string, Look> = {
  'subsidy:a': { prop: 'construction', tone: 'gold', time: 'day' },
  'subsidy:b': { prop: 'volunteers', tone: 'gold', time: 'day' },
  'stormDamage:a': { prop: 'cleanup', tone: 'blue', time: 'dawn' },
  'stormDamage:b': { prop: 'lightning', tone: 'blue', time: 'night' },
  'festival:a': { prop: 'fireworks', tone: 'gold', time: 'night' },
  'festival:b': { at: 'hall', tone: 'white' },
  'frost:a': { prop: 'cleanup', tone: 'blue', time: 'dawn' },
  'frost:b': { prop: 'snow', tone: 'blue', time: 'dawn' },
  'donor:a': { prop: 'ribbon', tone: 'gold', time: 'day' },
  'donor:b': { prop: 'ribbon', tone: 'gold', time: 'day' },
  'petition:a': { prop: 'voting', tone: 'gold', time: 'day' },
  'petition:b': { prop: 'voting', tone: 'gold', time: 'day' },
  'envelope:a': { prop: 'money', at: 'hall', tone: 'red', time: 'night' },
  'envelope:b': { prop: 'flashes', at: 'hall', tone: 'blue' },
  'statue:a': { prop: 'statue', tone: 'red', time: 'dusk' },
  'statue:b': { prop: 'volunteers', tone: 'gold', time: 'day' },
  'cheapAsphalt:a': { prop: 'construction', tone: 'red', time: 'day' },
  'cheapAsphalt:b': { prop: 'voting', at: 'hall', tone: 'blue' },
  'fireworks:a': { prop: 'fireworks', tone: 'red', time: 'night' },
  'fireworks:b': { at: 'hall', tone: 'white' },
  'parkSale:a': { prop: 'bulldozer', tone: 'red', time: 'day' },
  'parkSale:b': { prop: 'volunteers', tone: 'gold', time: 'day' },
  'cousin:a': { prop: 'money', at: 'hall', tone: 'red', time: 'night' },
  'cousin:b': { prop: 'voting', at: 'hall', tone: 'blue' },
  'protest:a': { prop: 'speech', at: 'district', tone: 'gold', time: 'dusk' },
  'protest:b': { prop: 'flashes', at: 'hall', tone: 'red' },
}

/** Policies switched on, shown where they happen in the city. */
const POLICY_FX: Record<string, Look> = {
  lights: { prop: 'lamps', time: 'night' },
  roads: { prop: 'construction', time: 'day' },
  clean: { prop: 'cleanup', time: 'dawn' },
  voice: { prop: 'visitors', at: 'hall', time: 'dusk' },
  taxes: { prop: 'money', at: 'hall', time: 'dusk' },
  people: { prop: 'voting', time: 'day' },
  smart: { prop: 'sensors', time: 'night' },
}

/** How close the camera comes for each prop: crowds and machines close up, the sky from further away. */
const near = (prop?: PropKind) => (prop === 'fireworks' ? { zoom: 16.4, pitch: 58 } : prop === 'snow' || prop === 'lightning' ? { zoom: 18.4, pitch: 72 } : prop === 'lamps' || prop === 'sensors' ? { zoom: 19.1, pitch: 62 } : { zoom: 19.45, pitch: 66 })

const FALLOUT_NEWS: Record<string, string> = {
  envelope: 'falloutEnvelope', cheapAsphalt: 'falloutAsphalt', cousin: 'falloutCousin', fireworks: 'falloutFireworks', statue: 'falloutStatue',
}

let counter = 0

export function useGameFilms() {
  const { t, lang } = useLang()
  const w = W[lang]
  const title = (key: string) => t(key as TKey) ?? key

  return (cue: CinemaCue): CinematicPlan | null => {
    const id = `${cue.kind}-${++counter}`
    switch (cue.kind) {
      case 'event': {
        if (cue.event === 'protest') {
          const district = cue.district ?? 'center'
          const c = districtCentre(district)
          return {
            id, time: 'night', shots: [
              { center: [c.lon, c.lat], zoom: 14.2, pitch: 45, bearing: -40, hold: 1600, orbit: 10, card: true, sound: 'braam', tone: 'red', kicker: title(districtName(district)), title: w.protest },
              { center: [c.lon, c.lat], zoom: 19.3, pitch: 78, bearing: 20, hold: 5200, orbit: 40, sound: 'drum', tone: 'red', effect: 'protest', chants: w.chants, kicker: w.protest, title: title(districtName(district)), subtitle: `„${w.chants[1]}“` },
            ],
          }
        }
        const fx = EVENT_FX[cue.event] ?? {}
        return {
          id, time: fx.time ?? 'dusk', shots: [
            { center: fx.effect === 'money' || fx.effect === 'flashes' || fx.effect === 'stamp' ? TOWN_HALL : CITY.center, zoom: fx.effect === 'fireworks' ? 16.4 : fx.effect === 'snow' || fx.effect === 'lightning' ? 18.4 : 19.1, pitch: fx.effect === 'fireworks' ? 58 : 76, bearing: -20, hold: 3800, orbit: 30, card: true, sound: 'braam', tone: fx.tone ?? 'gold', kicker: w.event, title: title(`news_${cue.event}_title`), effect: fx.effect, stamp: fx.stamp ? w.stamps[fx.stamp] : undefined },
          ],
        }
      }
      case 'scandal':
        return {
          id, time: 'night', shots: [
            { center: TOWN_HALL, zoom: 19.2, pitch: 76, bearing: 140, hold: 3600, orbit: 25, card: true, sound: 'hit', tone: 'red', kicker: w.scandal, title: title(`news_${FALLOUT_NEWS[cue.fallout]}_title`), effect: 'stamp', stamp: w.stamps.scandal },
          ],
        }
      case 'action': {
        const fx = ACTION_FX[cue.action]
        if (!fx) return null
        const place = fx.at === 'city' ? CITY.center : TOWN_HALL
        const tone = fx.tone ?? 'gold'
        return {
          id, time: fx.time ?? 'dusk', shots: [
            { center: place, zoom: 16.4, pitch: 58, bearing: 30, hold: 600, orbit: 8, sound: 'whoosh', tone, kicker: w.meeting },
            { center: place, ...near(fx.prop), bearing: 40, hold: 4800, orbit: 30, sound: 'hit', tone, kicker: w.meeting, title: title(`action_${cue.action}_name`), subtitle: title(`action_${cue.action}_desc`), prop: fx.prop },
          ],
        }
      }
      case 'repair':
        // Repairs are not a film: they work live on the map, week after week, where they happen.
        return null
      case 'repairsDone': {
        const spots = cue.spots.slice(0, 3)
        if (!spots.length) return null
        return {
          id, time: 'dusk', shots: spots.map((s, i): Shot => ({
            center: [s.lon, s.lat], zoom: 18.2, pitch: 62, bearing: -30 + i * 60, hold: 2200, orbit: 24, sound: i ? 'whoosh' : 'hit', tone: 'gold',
            kicker: i === 0 ? `${w.done} · ${w.finished(cue.count)}` : w.done, title: title(`cat_${s.category}`), effect: 'done',
          })),
        }
      }
      case 'policy': {
        const fx = POLICY_FX[cue.policy]
        if (cue.on && fx?.prop) {
          const place = fx.at === 'hall' ? TOWN_HALL : CITY.center
          return {
            id, time: fx.time ?? 'dusk', shots: [
              { center: place, zoom: 15.6, pitch: 55, bearing: -60, hold: 900, orbit: 12, card: true, sound: 'braam', tone: 'gold', kicker: w.policy, title: title(`policy_${cue.policy}_name`) },
              { center: place, ...near(fx.prop), bearing: -20, hold: 5000, orbit: 36, sound: 'hit', tone: 'gold', kicker: w.policy, title: title(`policy_${cue.policy}_name`), subtitle: title(`policy_${cue.policy}_desc`), prop: fx.prop },
            ],
          }
        }
        return {
          id, time: 'dusk', shots: [
            { center: TOWN_HALL, zoom: 17.2, pitch: 60, bearing: -60, hold: 4000, orbit: 20, sound: 'hit', tone: cue.on ? 'gold' : 'white', kicker: cue.on ? w.policy : w.policyOff, title: title(`policy_${cue.policy}_name`), subtitle: title(`policy_${cue.policy}_desc`) },
          ],
        }
      }
      case 'choice': {
        const fx = CHOICE_FX[`${cue.event}:${cue.option}`]
        if (!fx) return null
        const words = { tone: fx.tone ?? 'gold', kicker: `${w.decision} · ${title(`news_${cue.event}_title`)}`, title: title(`news_${cue.event}_opt_${cue.option}`) } as const
        const c = cue.district ? districtCentre(cue.district) : null
        const place: [number, number] = fx.at === 'district' && c ? [c.lon, c.lat] : fx.at === 'hall' ? TOWN_HALL : CITY.center
        if (!fx.prop) return { id, time: 'dusk', shots: [{ center: place, zoom: 17.2, pitch: 60, bearing: 160, hold: 4000, orbit: 20, sound: 'hit', ...words }] }
        return {
          id, time: fx.time ?? 'dusk', shots: [
            { center: place, ...near(fx.prop), bearing: -25, hold: 5000, orbit: 36, sound: fx.tone === 'red' ? 'hit' : 'whoosh', ...words, prop: fx.prop, chants: w.chants },
          ],
        }
      }
      case 'week':
        return {
          id, time: 'dusk', shots: [
            { center: CITY.center, zoom: 14.4, pitch: 62, bearing: -30, hold: 3200, orbit: 50, card: true, sound: 'whoosh', tone: 'gold', kicker: w.weekKicker, title: w.week(cue.week), subtitle: w.weekSub(cue.approval, `${cue.budget.toLocaleString(lang === 'bg' ? 'bg-BG' : 'en-GB')} €`) },
          ],
        }
      case 'term':
        return {
          id, time: 'dawn', shots: [
            { center: CITY.center, zoom: 12.6, pitch: 30, bearing: -80, hold: 1400, orbit: 20, card: true, sound: 'braam', tone: 'gold', kicker: w.termKicker, title: w.term(cue.term) },
            { center: TOWN_HALL, zoom: 17.2, pitch: 72, bearing: 20, hold: 3400, orbit: 40, sound: 'hit', tone: 'gold', kicker: w.termKicker, title: w.term(cue.term), subtitle: w.termSub, prop: 'visitors' },
          ],
        }
      case 'goal':
        return {
          id, time: 'dusk', shots: [
            { center: TOWN_HALL, zoom: 18.2, pitch: 64, bearing: 120, hold: 3600, orbit: 30, sound: 'hit', tone: 'gold', kicker: w.goalKicker, title: w.goal, prop: 'done' },
          ],
        }
      case 'levelUp':
        return {
          id, time: 'night', shots: [
            { center: CITY.center, zoom: 14.6, pitch: 58, bearing: 0, hold: 3400, orbit: 60, card: true, sound: 'braam', tone: 'gold', kicker: w.level, title: title(`level_${cue.level}`), effect: 'fireworks' },
          ],
        }
    }
  }
}
