import { useSyncExternalStore } from 'react'
import { setMusicMuted } from './musicPlayer'

// Small game sounds, made with the Web Audio API (no sound files to download).
// Muted state is remembered in localStorage.

export type Sound = 'coin' | 'week' | 'level' | 'event' | 'success' | 'click' | 'hover' | 'launch' | 'scandal'

const KEY = 'dobrich.sound'
let ctx: AudioContext | null = null
let muted = read()
const listeners = new Set<() => void>()
setMusicMuted(muted)

function read() {
  try {
    return localStorage.getItem(KEY) === 'off'
  } catch {
    return false
  }
}

/** [frequency Hz, start s, length s] for each note */
const NOTES: Record<Sound, { wave: OscillatorType; gain: number; notes: [number, number, number][] }> = {
  coin: { wave: 'square', gain: 0.05, notes: [[988, 0, 0.07], [1319, 0.07, 0.16]] },
  week: { wave: 'triangle', gain: 0.12, notes: [[523, 0, 0.18], [659, 0.12, 0.18], [784, 0.24, 0.32]] },
  level: { wave: 'triangle', gain: 0.13, notes: [[523, 0, 0.12], [659, 0.1, 0.12], [784, 0.2, 0.12], [1047, 0.3, 0.45], [1319, 0.42, 0.5]] },
  event: { wave: 'sine', gain: 0.14, notes: [[440, 0, 0.22], [554, 0.18, 0.22], [440, 0.36, 0.3]] },
  success: { wave: 'triangle', gain: 0.11, notes: [[784, 0, 0.12], [1175, 0.1, 0.3]] },
  click: { wave: 'sine', gain: 0.08, notes: [[660, 0, 0.06]] },
  // Menu: a faint glassy tick on hover, a rising shimmer when an option is chosen
  hover: { wave: 'sine', gain: 0.025, notes: [[1568, 0, 0.05]] },
  launch: { wave: 'sine', gain: 0.07, notes: [[392, 0, 0.5], [587, 0.08, 0.5], [784, 0.16, 0.55], [1175, 0.26, 0.7], [1568, 0.38, 0.8]] },
  // A bad decision coming back
  scandal: { wave: 'sawtooth', gain: 0.05, notes: [[220, 0, 0.25], [207, 0.2, 0.3], [185, 0.42, 0.5]] },
}

export function playSound(sound: Sound) {
  if (muted || typeof window === 'undefined' || !('AudioContext' in window)) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const { wave, gain, notes } = NOTES[sound]
    const now = ctx.currentTime
    for (const [freq, start, length] of notes) {
      const osc = ctx.createOscillator()
      const amp = ctx.createGain()
      osc.type = wave
      osc.frequency.value = freq
      amp.gain.setValueAtTime(0.0001, now + start)
      amp.gain.exponentialRampToValueAtTime(gain, now + start + 0.015)
      amp.gain.exponentialRampToValueAtTime(0.0001, now + start + length)
      osc.connect(amp).connect(ctx.destination)
      osc.start(now + start)
      osc.stop(now + start + length + 0.05)
    }
  } catch {
    // Sound is a nice extra; never let it break the game.
  }
}

export function setMuted(value: boolean) {
  muted = value
  setMusicMuted(value)
  try {
    localStorage.setItem(KEY, value ? 'off' : 'on')
  } catch {
    // ignore
  }
  listeners.forEach((l) => l())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useMuted() {
  return useSyncExternalStore(subscribe, () => muted)
}
