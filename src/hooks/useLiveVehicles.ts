import { useEffect, useState } from 'react'
import { CACHE_MS, trackLiveVehicles, type LiveAnswer } from '../transit/liveVehicles'

/**
 * Where every public transport vehicle with a live feed is now (or only `feeds`'), asked again every
 * 10 s while the page is visible. The same as Path Finder's useLiveVehicles, without its server.
 */
export function useLiveVehicles(feeds?: readonly string[], intervalMs = CACHE_MS) {
  const key = feeds ? [...feeds].sort().join(',') : '*'
  const [state, setState] = useState<{ key: string; data: LiveAnswer | null; error: Error | null }>({
    key,
    data: null,
    error: null,
  })

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const chosen = key === '*' ? undefined : key.split(',').filter(Boolean)
    const ask = () => {
      if (stopped) return
      if (document.hidden) {
        timer = setTimeout(ask, intervalMs) // hidden tab: ask again once it is seen
        return
      }
      trackLiveVehicles(chosen)
        .then(
          (data) => { if (!stopped) setState({ key, data, error: null }) },
          (error: unknown) => {
            if (!stopped) setState({ key, data: null, error: error instanceof Error ? error : new Error(String(error)) })
          },
        )
        .finally(() => { if (!stopped) timer = setTimeout(ask, intervalMs) })
    }
    ask()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [key, intervalMs])

  // An answer for other feeds (before the first answer for these) is not shown.
  const current = state.key === key
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: !current || (!state.data && !state.error),
  }
}
