import { useEffect } from 'react'
import { weatherKind, type Weather } from '../hooks/useWeather'
import { unlock } from './achievements'
import type { Mayor } from './useMayor'

/**
 * Watches the app and the Mayor game and unlocks the achievements that follow from its state.
 * (Achievements that follow from a single action, like voting, are unlocked where the action happens.)
 */
export function useAchievementWatcher({ mayor, isMayor, inCity, weather }: {
  mayor: Mayor
  isMayor: boolean
  /** The title screen is closed and the city is on screen */
  inCity: boolean
  weather: Weather | null
}) {
  const state = mayor.state

  useEffect(() => {
    if (!inCity) return
    unlock('firstLook')
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Sofia' }).format(new Date()))
    if (hour < 5) unlock('nightOwl')
  }, [inCity])

  useEffect(() => {
    if (!inCity || !weather) return
    const kind = weatherKind(weather.code)
    if (kind === 'rain' || kind === 'snow' || kind === 'storm' || kind === 'fog') unlock('stormWatcher')
  }, [inCity, weather])

  useEffect(() => {
    if (!state) return
    if (isMayor && state.introShown) unlock('sworn')
    if (state.repairsDone >= 1) unlock('firstRepair')
    if (state.level >= 5) unlock('builder')
    if (state.budget >= 20_000) unlock('richMayor')
    if (state.deeds.includes('envelope')) unlock('envelope')
    if (state.deeds.includes('statue')) unlock('bronze')
    if (state.deeds.includes('parkSale')) unlock('parking')
    if (state.impeached) unlock('impeached')
    if (state.over && !state.impeached) {
      unlock('fullTerm')
      if ((state.history.at(-1) ?? 0) >= 80) unlock('legend')
      if (state.deeds.length === 0) unlock('cleanHands')
    }
  }, [state, isMayor])
}
