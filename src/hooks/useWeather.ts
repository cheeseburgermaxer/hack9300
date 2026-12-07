import { useEffect, useState } from 'react'
import { CITY } from '../config'

export interface Weather {
  temperature: number
  /** WMO weather code, see https://open-meteo.com/en/docs */
  code: number
  isDay: boolean
}

/** Current weather in Dobrich from Open-Meteo (free, no key). Refreshes every 15 minutes. */
export function useWeather() {
  const [weather, setWeather] = useState<Weather | null>(null)

  useEffect(() => {
    let cancelled = false
    const [lon, lat] = CITY.center
    const load = async () => {
      try {
        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&timezone=auto`,
        )
        const json = await res.json()
        if (!cancelled && json.current) {
          setWeather({ temperature: json.current.temperature_2m, code: json.current.weather_code, isDay: json.current.is_day === 1 })
        }
      } catch {
        // No internet: just hide the weather
      }
    }
    load()
    const timer = setInterval(load, 15 * 60_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])

  return weather
}

/** Rough weather type from a WMO code, used to pick an icon. */
export function weatherKind(code: number): 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'storm' {
  if (code <= 1) return 'clear'
  if (code <= 3) return 'cloudy'
  if (code <= 48) return 'fog'
  if (code >= 95) return 'storm'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  return 'rain'
}
