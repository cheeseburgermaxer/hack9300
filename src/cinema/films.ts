import { CITY } from '../config'
import { districtCentre, districtName } from '../game/districts'
import { useLang, type TKey } from '../i18n'
import type { CinematicPlan, Shot } from '../multiplayer/Cinematic'
import type { EffectKind } from '../multiplayer/CineEffect'
import type { SceneKind } from './MeetingScene'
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
  },
  en: {
    protest: 'Protest', meeting: "The mayor's office", event: 'City event', scandal: 'Scandal', repair: 'Repair begins',
    urgent: 'Urgent repair', done: 'Repairs finished', policy: 'New policy', policyOff: 'Policy ends', level: 'New level',
    chants: ['Resign!', 'Fix our streets!', 'Dobrich deserves better!', 'Hear us!'],
    stamps: { fireDeputy: 'Fired', openBooks: 'Open books', dirt: 'Dirt', scandal: 'Scandal', parkSale: 'Sold', cousin: 'Nepotism' },
    finished: (n: number) => `${n} finished`,
  },
}

const ACTION_FX: Record<string, { effect?: EffectKind; stamp?: keyof typeof W.bg.stamps; tone?: Shot['tone']; scene?: SceneKind }> = {
  press: { effect: 'flashes', scene: 'press' },
  townHall: { scene: 'hall' },
  gala: { effect: 'confetti', scene: 'dinner' },
  councilDinner: { effect: 'money', tone: 'red', scene: 'dinner' },
  lobby: { effect: 'money', scene: 'office' },
  volunteers: { effect: 'confetti' },
  openBooks: { effect: 'stamp', stamp: 'openBooks', tone: 'blue', scene: 'office' },
  ribbon: { effect: 'confetti' },
  emergencyFee: { effect: 'money', tone: 'red', scene: 'office' },
  staffBonus: { effect: 'money', scene: 'hall' },
  overtime: { effect: 'construction' },
  dirt: { effect: 'stamp', stamp: 'dirt', tone: 'red', scene: 'office' },
  fireDeputy: { effect: 'stamp', stamp: 'fireDeputy', tone: 'red', scene: 'office' },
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
        const fx = ACTION_FX[cue.action] ?? {}
        const lobby = cue.action === 'lobby'
        const words = { tone: fx.tone ?? 'gold', kicker: w.meeting, title: title(`action_${cue.action}_name`), subtitle: title(`action_${cue.action}_desc`), effect: fx.effect, stamp: fx.stamp ? w.stamps[fx.stamp] : undefined } as const
        // The approach: the map camera flies to the town hall (or towards Sofia), then the room.
        const approach: Shot = {
          center: lobby ? [27.78, 43.57] : TOWN_HALL, zoom: lobby ? 13.2 : 17.8, pitch: lobby ? 55 : 70, bearing: lobby ? -95 : 160, hold: fx.scene ? 500 : 2800, orbit: 12,
          sound: 'whoosh', tone: words.tone, kicker: fx.scene ? w.meeting : words.kicker, ...(fx.scene ? {} : words),
        }
        if (!fx.scene) return { id, time: 'dusk', shots: [approach] }
        return { id, time: 'dusk', shots: [approach, { ...approach, hold: 4600, sound: 'hit', scene: fx.scene, ...words }] }
      }
      case 'repair':
        return {
          id, time: 'day', shots: [
            { center: [cue.lon, cue.lat], zoom: 18.5, pitch: 70, bearing: 35, hold: 3400, orbit: 30, sound: 'hit', tone: cue.urgent ? 'red' : 'gold', kicker: cue.urgent ? w.urgent : w.repair, title: title(`cat_${cue.category}`), subtitle: cue.district ? title(districtName(cue.district)) : undefined, effect: 'construction' },
          ],
        }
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
      case 'policy':
        return {
          id, time: 'dusk', shots: [
            { center: TOWN_HALL, zoom: 17.4, pitch: 68, bearing: -60, hold: 500, orbit: 10, sound: 'whoosh', tone: cue.on ? 'gold' : 'white', kicker: cue.on ? w.policy : w.policyOff },
            { center: TOWN_HALL, zoom: 17.4, pitch: 68, bearing: -60, hold: 4000, scene: 'office', sound: 'hit', tone: cue.on ? 'gold' : 'white', kicker: cue.on ? w.policy : w.policyOff, title: title(`policy_${cue.policy}_name`), subtitle: title(`policy_${cue.policy}_desc`) },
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
