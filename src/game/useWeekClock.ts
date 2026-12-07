import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

// Time controls for Mayor mode: pause, play and fast-forward, like a city builder.
// The week fills up day by day; when it is full, the week ends on its own.

export type Speed = 0 | 1 | 2

/** How long a week lasts at each speed, in milliseconds */
export const WEEK_MS: Record<Exclude<Speed, 0>, number> = { 1: 30_000, 2: 10_000 }
export const DAYS = 7

/**
 * `onWeek` is called when the week is full. `hold` pauses the clock without changing
 * the chosen speed (a pop-up or a dialog is open, the term is over…).
 */
export function useWeekClock(onWeek: () => void, hold: boolean) {
  const [speed, setSpeed] = useState<Speed>(0)
  const progress = useRef(0)
  const listeners = useRef(new Set<() => void>())
  const onWeekRef = useRef(onWeek)
  useEffect(() => {
    onWeekRef.current = onWeek
  }, [onWeek])

  const notify = useCallback(() => listeners.current.forEach((l) => l()), [])

  useEffect(() => {
    if (!speed || hold) return
    let last = performance.now()
    const timer = setInterval(() => {
      const now = performance.now()
      // A hidden tab can skip a lot of time: never jump more than a day at once.
      progress.current = Math.min(1, progress.current + Math.min(now - last, WEEK_MS[speed] / DAYS) / WEEK_MS[speed])
      last = now
      if (progress.current >= 1) {
        progress.current = 0
        onWeekRef.current()
      }
      notify()
    }, 120)
    return () => clearInterval(timer)
  }, [speed, hold, notify])

  const subscribe = useCallback((listener: () => void) => {
    listeners.current.add(listener)
    return () => {
      listeners.current.delete(listener)
    }
  }, [])

  /** Back to the first day (after the week was ended by hand). */
  const reset = useCallback(() => {
    progress.current = 0
    notify()
  }, [notify])

  return { speed, setSpeed, hold, subscribe, getProgress: useCallback(() => progress.current, []), reset }
}

export type WeekClock = ReturnType<typeof useWeekClock>

/** 0–1 progress of the current week, re-rendered only where it is shown. */
export function useWeekProgress(clock: WeekClock) {
  return useSyncExternalStore(clock.subscribe, clock.getProgress)
}
