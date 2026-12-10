import { useSyncExternalStore } from 'react'

// How much the app moves: "full" (the default) or "calm" (short fades instead of big motion,
// no drifting stars). Chosen in Settings and remembered; it sets <html data-motion="…">,
// which the stylesheets read.

export type Motion = 'full' | 'calm'

const KEY = 'dobrich.motion'
const listeners = new Set<() => void>()
let motion: Motion = read()
apply()

function read(): Motion {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'calm' || saved === 'full') return saved
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'full'
  } catch {
    return 'full'
  }
}

function apply() {
  if (typeof document !== 'undefined') document.documentElement.dataset.motion = motion
}

export function setMotion(value: Motion) {
  motion = value
  try {
    localStorage.setItem(KEY, value)
  } catch {
    // Still works for this visit.
  }
  apply()
  listeners.forEach((l) => l())
}

/** True when the user chose calm motion. */
export const isCalm = () => motion === 'calm'

export function subscribeMotion(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useMotion() {
  return useSyncExternalStore(subscribeMotion, () => motion)
}
