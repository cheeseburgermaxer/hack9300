import { useSyncExternalStore } from 'react'
import { weatherKind, type Weather } from '../hooks/useWeather'

const KEY = 'dobrich.weatherfx'
const listeners = new Set<() => void>()
let enabled = readEnabled()

function readEnabled() {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

function setEnabled(on: boolean) {
  if (enabled === on) return
  enabled = on
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off')
  } catch {
    // Keep the setting for this visit if storage is unavailable.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useWeatherFx(): [boolean, (on: boolean) => void] {
  return [useSyncExternalStore(subscribe, () => enabled, () => true), setEnabled]
}

export type WeatherEffect = 'snow' | 'rain' | 'storm' | 'fog'

export function weatherEffectFor(weather: Weather | null): WeatherEffect | null {
  const override = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('weather')
  if (override === 'clear') return null
  if (override === 'snow' || override === 'rain' || override === 'storm' || override === 'fog') return override
  const kind = weather ? weatherKind(weather.code) : null
  return kind === 'snow' || kind === 'rain' || kind === 'storm' || kind === 'fog' ? kind : null
}
