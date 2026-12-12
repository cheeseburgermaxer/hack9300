import { ROCK_VERSIONS, TRACKS, type MusicStyle, type TrackId } from './musicCatalog'

const VOLUME_KEY = 'dobrich.music.volume'
const STYLE_KEY = 'dobrich.music.style'
// Scene music that repeats until the scene changes (results and montages play once).
const AMBIENT_TRACKS = new Set<TrackId>([
  'main-menu', 'mayor-mode', 'mayor-mode-rock', 'dusk-night', 'shared-city', 'city-under-pressure', 'city-under-pressure-rock', 'vote-count',
])

function savedStyle(): MusicStyle {
  try {
    return localStorage.getItem(STYLE_KEY) === 'rock' ? 'rock' : 'normal'
  } catch {
    return 'normal'
  }
}

function savedVolume() {
  try {
    const saved = localStorage.getItem(VOLUME_KEY)
    if (saved !== null && Number.isFinite(Number(saved))) return Math.min(1, Math.max(0, Number(saved)))
  } catch {
    // Music works without access to storage.
  }
  return 0.35
}

interface MusicState {
  id: TrackId
  status: 'paused' | 'loading' | 'playing' | 'error'
  following: boolean
  time: number
  duration: number
  volume: number
  /** Normal or Rock: which version of a scene's music plays */
  style: MusicStyle
}

let state: MusicState = {
  id: 'main-menu', status: 'paused', following: true, time: 0, duration: 0, volume: savedVolume(), style: savedStyle(),
}
let scene: TrackId = 'main-menu'
let audio: HTMLAudioElement | undefined
let loaded: TrackId | undefined
let started = false
let triedTitleAutoplay = false
let wantsPlayback = false
let muted = false
let request = 0
const listeners = new Set<() => void>()

function update(changes: Partial<MusicState>) {
  if (Object.entries(changes).every(([key, value]) => state[key as keyof MusicState] === value)) return
  state = { ...state, ...changes }
  listeners.forEach((listener) => listener())
}

export const getMusicState = () => state

export function subscribeMusic(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function getAudio() {
  if (audio) return audio
  const player = new Audio()
  player.preload = 'none'
  player.muted = muted
  player.volume = state.volume
  const updateTime = () => update({ time: player.currentTime, duration: Number.isFinite(player.duration) ? player.duration : 0 })
  player.addEventListener('timeupdate', updateTime)
  player.addEventListener('durationchange', updateTime)
  player.addEventListener('playing', () => {
    if (wantsPlayback && !player.paused) {
      started = true
      update({ status: 'playing' })
    }
  })
  player.addEventListener('waiting', () => {
    if (wantsPlayback && !player.paused) update({ status: 'loading' })
  })
  player.addEventListener('pause', () => {
    if (state.status === 'playing') update({ status: 'paused' })
  })
  player.addEventListener('error', () => update({ status: 'error' }))
  player.addEventListener('ended', () => {
    if (!player.ended) return
    if (!state.following && wantsPlayback) skipMusic(1)
    else update({ status: 'paused' })
  })
  audio = player
  return player
}

function playTrack(id: TrackId) {
  const player = getAudio()
  const attempt = ++request
  wantsPlayback = true
  player.loop = state.following && AMBIENT_TRACKS.has(id)
  if (loaded !== id || player.error) {
    loaded = id
    player.src = `${import.meta.env.BASE_URL}music/${id}.mp3`
    update({ id, time: 0, duration: 0 })
  }
  if (player.paused) update({ status: 'loading' })
  void player.play().catch((error: DOMException) => {
    if (attempt !== request) return
    if (error.name === 'NotAllowedError') {
      wantsPlayback = false
      update({ status: 'paused' })
    } else if (error.name !== 'AbortError') {
      update({ status: 'error' })
    }
  })
}

/** The track a scene plays in the chosen style. */
const styled = (id: TrackId) => (state.style === 'rock' ? ROCK_VERSIONS[id] ?? id : id)

// App-level scene changes share one player with the jukebox and respect manual selections.
export function setMusicScene(id: TrackId) {
  if (scene === id) return
  scene = id
  if (!state.following) return
  if (wantsPlayback) playTrack(styled(id))
  else update({ id: styled(id), time: 0, duration: 0, status: 'paused' })
}

/** Switches between the normal and the rock soundtrack; a playing scene changes at once. */
export function setMusicStyle(style: MusicStyle) {
  if (state.style === style) return
  update({ style })
  try {
    localStorage.setItem(STYLE_KEY, style)
  } catch {
    // The style applies for this session.
  }
  // A song picked in the jukebox switches to its other version too, when it has one.
  const counterpart = (Object.entries(ROCK_VERSIONS) as [TrackId, TrackId][]).find(([normal, rock]) => state.id === (style === 'rock' ? normal : rock))
  const next = state.following ? styled(scene) : counterpart ? counterpart[style === 'rock' ? 1 : 0] : state.id
  if (next === state.id) return
  if (wantsPlayback) playTrack(next)
  else update({ id: next, time: 0, duration: 0 })
}

export function tryTitleMusic() {
  if (triedTitleAutoplay || started || muted || state.volume === 0) return
  triedTitleAutoplay = true
  playTrack(styled(scene))
}

// Retry a blocked title start inside a trusted click without restarting an active or paused choice.
export function startGameMusic() {
  if (!started && !muted && state.volume > 0) playTrack(styled(scene))
}

export function setMusicMuted(value: boolean) {
  muted = value
  if (audio) audio.muted = value
}

export function chooseTrack(id: TrackId) {
  started = true
  update({ following: false })
  playTrack(id)
}

export function followGameMusic() {
  started = true
  update({ following: true })
  playTrack(styled(scene))
}

export function toggleMusicPlayback() {
  started = true
  if (state.status === 'playing' || state.status === 'loading') {
    request++
    wantsPlayback = false
    audio?.pause()
    update({ status: 'paused' })
  } else {
    playTrack(state.id)
  }
}

export function skipMusic(step: -1 | 1) {
  const current = TRACKS.findIndex(({ id }) => id === state.id)
  chooseTrack(TRACKS[(current + step + TRACKS.length) % TRACKS.length].id)
}

export function seekMusic(time: number) {
  if (!audio || loaded !== state.id || state.duration <= 0) return
  audio.currentTime = Math.min(Math.max(0, time), state.duration)
  update({ time: audio.currentTime })
}

export function setMusicVolume(value: number) {
  if (audio) audio.volume = value
  update({ volume: value })
  try {
    localStorage.setItem(VOLUME_KEY, String(value))
  } catch {
    // The volume applies for this session.
  }
}
