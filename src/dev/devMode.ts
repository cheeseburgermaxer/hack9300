import { useSyncExternalStore } from 'react'

// Developer mode: a panel with a performance meter and shortcuts for testing and rehearsing the
// demo. Turned on in Settings, with Ctrl+Shift+D, or by opening the app with ?dev in the address.

const KEY = 'dobrich.dev'
const listeners = new Set<() => void>()

function read() {
  try {
    if (new URLSearchParams(window.location.search).has('dev')) return true
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

let on = typeof window === 'undefined' ? false : read()

export function setDevMode(value: boolean) {
  if (on === value) return
  on = value
  try {
    if (value) localStorage.setItem(KEY, '1')
    else localStorage.removeItem(KEY)
  } catch {
    // Developer mode then lasts for this visit.
  }
  listeners.forEach((l) => l())
}

export function useDevMode() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => on,
    () => false,
  )
}

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && (e.key === 'D' || e.key === 'd')) {
      e.preventDefault()
      setDevMode(!on)
    }
  })
}
