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

export type CinemaSound = 'braam' | 'hit' | 'drum' | 'whoosh' | 'pop'

/**
 * Trailer sounds for the title screen, synthesized on the spot: a low brass "braam",
 * a deep impact, a lighter trailer drum, a rising whoosh and the film leader's "2-pop".
 * Browsers keep audio off until the first click or key, so before that these are silent.
 */
export function playCinematic(sound: CinemaSound) {
  if (muted || typeof window === 'undefined' || !('AudioContext' in window)) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const c = ctx
    const now = c.currentTime
    const master = c.createGain()
    master.connect(c.destination)

    const envelope = (gain: GainNode, peak: number, attack: number, hold: number, release: number) => {
      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.exponentialRampToValueAtTime(peak, now + attack)
      gain.gain.setValueAtTime(peak, now + attack + hold)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + attack + hold + release)
    }

    const noise = (seconds: number) => {
      const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      const src = c.createBufferSource()
      src.buffer = buffer
      return src
    }

    if (sound === 'braam') {
      // Detuned saws an octave and a fifth apart, opened up through a resonant low-pass
      const filter = c.createBiquadFilter()
      filter.type = 'lowpass'
      filter.Q.value = 6
      filter.frequency.setValueAtTime(120, now)
      filter.frequency.exponentialRampToValueAtTime(1600, now + 0.25)
      filter.frequency.exponentialRampToValueAtTime(260, now + 2.6)
      envelope(master, 0.2, 0.06, 0.9, 2.2)
      filter.connect(master)
      for (const f of [55, 55.4, 54.7, 82.4, 110, 109.4]) {
        const osc = c.createOscillator()
        osc.type = 'sawtooth'
        osc.frequency.value = f
        osc.connect(filter)
        osc.start(now)
        osc.stop(now + 3.4)
      }
      const sub = c.createOscillator()
      const subGain = c.createGain()
      sub.frequency.value = 41
      subGain.gain.value = 0.6
      sub.connect(subGain).connect(master)
      sub.start(now)
      sub.stop(now + 3.4)
    } else if (sound === 'hit' || sound === 'drum') {
      // A sine that drops in pitch, with a short burst of low noise on top
      const heavy = sound === 'hit'
      const osc = c.createOscillator()
      osc.frequency.setValueAtTime(heavy ? 130 : 170, now)
      osc.frequency.exponentialRampToValueAtTime(heavy ? 32 : 48, now + (heavy ? 0.6 : 0.3))
      const body = c.createGain()
      body.gain.setValueAtTime(0.0001, now)
      body.gain.exponentialRampToValueAtTime(heavy ? 0.55 : 0.32, now + 0.005)
      body.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 1.4 : 0.55))
      osc.connect(body).connect(master)
      osc.start(now)
      osc.stop(now + 1.5)
      const burst = noise(0.3)
      const low = c.createBiquadFilter()
      low.type = 'lowpass'
      low.frequency.value = heavy ? 900 : 1800
      const burstGain = c.createGain()
      burstGain.gain.setValueAtTime(heavy ? 0.35 : 0.18, now)
      burstGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25)
      burst.connect(low).connect(burstGain).connect(master)
      burst.start(now)
    } else if (sound === 'whoosh') {
      const src = noise(1.4)
      const band = c.createBiquadFilter()
      band.type = 'bandpass'
      band.Q.value = 1.2
      band.frequency.setValueAtTime(220, now)
      band.frequency.exponentialRampToValueAtTime(2800, now + 0.9)
      band.frequency.exponentialRampToValueAtTime(600, now + 1.3)
      envelope(master, 0.22, 0.8, 0.05, 0.45)
      src.connect(band).connect(master)
      src.start(now)
    } else {
      // The film leader's "2-pop": one frame of 1 kHz
      const osc = c.createOscillator()
      osc.frequency.value = 1000
      master.gain.setValueAtTime(0.09, now)
      master.gain.setValueAtTime(0.0001, now + 0.042)
      osc.connect(master)
      osc.start(now)
      osc.stop(now + 0.06)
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
