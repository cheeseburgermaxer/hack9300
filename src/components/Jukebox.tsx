import { Disc3, ListMusic, Music2, Pause, Play, SkipBack, SkipForward, Volume1 } from 'lucide-react'
import { useId, useSyncExternalStore } from 'react'
import { MUSIC_CREDIT, TRACKS, type TrackGroup } from '../game/musicCatalog'
import {
  chooseTrack, followGameMusic, getMusicState, seekMusic, setMusicStyle, setMusicVolume,
  skipMusic, subscribeMusic, toggleMusicPlayback,
} from '../game/musicPlayer'
import { useLang, type TKey } from '../i18n'
import { useMotion } from '../motion'
import './jukebox.css'

const GROUPS: Record<TrackGroup, TKey> = {
  city: 'musicCity', election: 'musicElection', alternates: 'musicAlternates', training: 'musicTraining',
}
const SECTIONS = (Object.keys(GROUPS) as TrackGroup[]).map((group) => ({
  group,
  tracks: TRACKS.filter((track) => track.group === group),
}))

function displayTime(value: number) {
  const seconds = Math.floor(value)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function Jukebox() {
  const { t, tf, lang } = useLang()
  const motion = useMotion()
  const music = useSyncExternalStore(subscribeMusic, getMusicState)
  const track = TRACKS.find(({ id }) => id === music.id) ?? TRACKS[0]
  const playing = music.status === 'playing'
  const busy = music.status === 'loading'
  const PlayPause = playing || busy ? Pause : Play
  const seekId = useId()
  const volumeId = useId()

  return (
    <div className={`juke ${playing ? 'is-playing' : ''}`} data-motion={motion}>
      <div className="juke-player">
        <div className="juke-record" aria-hidden>
          <div className="juke-disc"><Music2 size={26} strokeWidth={1.5} /></div>
        </div>
        <div className="juke-now">
          <p className="juke-category">{t(GROUPS[track.group])}</p>
          <h3 aria-live="polite">{track[lang]}</h3>
          <p className="juke-credit">{tf('musicCredit', { name: MUSIC_CREDIT[lang] })}</p>
          <div className="juke-position">
            <label htmlFor={seekId} className="juke-sr">{t('musicSeek')}</label>
            <span aria-hidden>{displayTime(music.time)}</span>
            <input id={seekId} type="range" min={0} max={music.duration || 1} step={0.1}
              value={Math.min(music.time, music.duration)} disabled={!music.duration}
              aria-valuetext={`${displayTime(music.time)} / ${displayTime(music.duration)}`}
              onChange={(event) => seekMusic(event.currentTarget.valueAsNumber)} />
            <span aria-hidden>{displayTime(music.duration)}</span>
          </div>
          <div className="juke-controls">
            <button type="button" className="juke-icon" aria-label={t('musicPrevious')} onClick={() => skipMusic(-1)}><SkipBack size={18} aria-hidden /></button>
            <button type="button" className="juke-icon juke-play" aria-label={t(playing || busy ? 'musicPause' : 'musicPlay')} onClick={toggleMusicPlayback}><PlayPause size={21} aria-hidden /></button>
            <button type="button" className="juke-icon" aria-label={t('musicNext')} onClick={() => skipMusic(1)}><SkipForward size={18} aria-hidden /></button>
          </div>
          {(busy || music.status === 'error') && <p className="juke-message" role="status">{t(busy ? 'musicLoading' : 'musicError')}</p>}
        </div>
      </div>

      <div className="juke-tools">
        <label htmlFor={volumeId} className="juke-volume" title={t('musicVolume')}>
          <Volume1 size={18} aria-hidden />
          <span className="juke-sr">{t('musicVolume')}</span>
          <input id={volumeId} type="range" min={0} max={1} step={0.01} value={music.volume}
            aria-valuetext={`${Math.round(music.volume * 100)}%`}
            onChange={(event) => setMusicVolume(event.currentTarget.valueAsNumber)} />
        </label>
        <button type="button" className="juke-follow" aria-pressed={music.following} disabled={music.following} onClick={followGameMusic}>
          <ListMusic size={16} aria-hidden /> {t('musicFollow')}
        </button>
        <div className="juke-style" role="group" aria-label={t('musicStyle')}>
          <span>{t('musicStyle')}</span>
          {(['normal', 'rock'] as const).map((style) => (
            <button key={style} type="button" aria-pressed={music.style === style} className={music.style === style ? 'is-on' : ''} onClick={() => setMusicStyle(style)}>
              {t(style === 'rock' ? 'musicStyleRock' : 'musicStyleNormal')}
            </button>
          ))}
        </div>
      </div>

      <div className="juke-library">
        {SECTIONS.map(({ group, tracks }) => (
          <section key={group}>
            <h4>{t(GROUPS[group])}</h4>
            <ul>
              {tracks.map(({ id, [lang]: title }) => {
                const current = music.id === id
                return (
                  <li key={id}>
                    <button type="button" className="juke-track" aria-current={current || undefined} onClick={() => current && (playing || busy) ? toggleMusicPlayback() : chooseTrack(id)}>
                      {current && (playing || busy) ? <Pause size={15} aria-hidden /> : current ? <Disc3 size={15} aria-hidden /> : <Play size={15} aria-hidden />}
                      <span>{title}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
