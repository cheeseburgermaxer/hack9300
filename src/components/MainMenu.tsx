import { Bell, BellOff, CloudRain, Gauge, Languages, Music2, Pause, Presentation, Sparkles, Trash2, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { levelName } from '../game/progress'
import { MUSIC_CREDIT } from '../game/musicCatalog'
import { followGameMusic, getMusicState, setMusicStyle, startGameMusic, subscribeMusic, toggleMusicPlayback, tryTitleMusic } from '../game/musicPlayer'
import { playCinematic, playSound, setMuted, useMuted } from '../game/sound'
import type { Mayor } from '../game/useMayor'
import { useLang } from '../i18n'
import { isCalm, setMotion, useMotion } from '../motion'
import { CinemaIntro } from './CinemaIntro'
import type { Role } from '../types'
import { ACHIEVEMENTS, useAchievements } from '../game/achievements'
import { Constellation, type GlyphName } from './Constellation'
import { setLiveMode } from '../data/liveStore'
import { Starfield } from './Starfield'
import { MenuSkyline } from './MenuSkyline'
import { useWeatherFx } from '../fx/weatherEffects'
import { useGraphicsPreset, type GraphicsPreset } from '../map/graphics'
import { setDevMode, useDevMode } from '../dev/devMode'
import { setCinemaLevel, useCinemaLevel, type CinemaLevel } from '../cinema/cues'
import './menu.css'

const CollectionSky = lazy(() => import('./CollectionSky').then(({ CollectionSky }) => ({ default: CollectionSky })))
const Jukebox = lazy(() => import('./Jukebox').then(({ Jukebox }) => ({ default: Jukebox })))

type Screen = 'main' | 'how' | 'settings' | 'about' | 'confirmTerm' | 'confirmReset' | 'confirmDemo' | 'collection' | 'jukebox'

interface Props {
  /** "start" when the app opens, "pause" when opened from the map (shows Resume) */
  mode: 'start' | 'pause'
  role: Role
  mayor: Mayor
  popupsEnabled: boolean
  onTogglePopups: (on: boolean) => void
  onPrepareMap: () => void
  onResume: () => void
  onExplore: () => void
  onPlay: () => void
  onNewTerm: () => void
  /** Starts the repeatable demo term (same reports and events every time) */
  onStartDemo: () => void
}

interface Item {
  id: string
  glyph: GlyphName
  label: string
  hint?: string
  /** Leaves the menu with a short transition */
  leaves?: boolean
  accent?: 'gold' | 'pale'
  run: () => void
}

/** How long the launch animation runs before the menu hands over to the city. */
const LAUNCH_MS = 420

/** Title screen and pause menu with an illustrated night sky. */
export function MainMenu({ mode, role, mayor, popupsEnabled, onTogglePopups, onPrepareMap, onResume, onExplore, onPlay, onNewTerm, onStartDemo }: Props) {
  const { t, tf, lang, setLang } = useLang()
  const muted = useMuted()
  const [screen, setScreen] = useState<Screen>('main')
  const [launch, setLaunch] = useState<{ id: string; x: number; y: number } | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const state = mayor.state
  const started = Boolean(state?.introShown)
  const earned = Object.keys(useAchievements()).length
  const motion = useMotion()
  const [weatherFx, setWeatherFx] = useWeatherFx()
  const [graphics, setGraphics] = useGraphicsPreset()
  const devMode = useDevMode()
  const cinemaLevel = useCinemaLevel()
  const musicStyle = useSyncExternalStore(subscribeMusic, () => getMusicState().style)
  const still = motion === 'calm'
  // The cold open plays when the app opens; the menu waits behind it ("playing") and starts its own entrance as the title punches through.
  const [intro, setIntro] = useState<'playing' | 'revealing' | 'off'>(() => (mode === 'start' && !isCalm() ? 'playing' : 'off'))
  // The option under the mouse or keyboard, written huge behind the town like a film poster
  const [active, setActive] = useState<string | null>(null)

  useEffect(() => {
    if (mode === 'start') tryTitleMusic()
  }, [mode])

  // A slow camera drift: the moon, the searchlights and the town follow the mouse at different depths.
  useEffect(() => {
    const el = root.current
    if (!el || mode !== 'start' || still) return
    const onMove = (e: PointerEvent) => {
      el.style.setProperty('--mx', (e.clientX / window.innerWidth - 0.5).toFixed(3))
      el.style.setProperty('--my', (e.clientY / window.innerHeight - 0.5).toFixed(3))
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [mode, still])

  // Move focus to the first option of every screen.
  useLayoutEffect(() => {
    root.current?.querySelector<HTMLElement>('[data-first], .nx-item, button')?.focus({ preventScroll: true })
  }, [screen])

  // After the launch animation, do what was chosen.
  const pending = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (!launch) return
    const timer = setTimeout(() => pending.current?.(), still ? 150 : LAUNCH_MS)
    return () => clearTimeout(timer)
  }, [launch, still])

  const go = (item: Item, el: HTMLElement) => {
    if (launch) return
    startGameMusic()
    // Going into a new scene brings back the scene's music, even after a song picked in the jukebox.
    if (item.leaves && item.id !== 'resume' && !getMusicState().following) followGameMusic()
    if (!item.leaves) {
      playSound('click')
      item.run()
      return
    }
    const glyph = el.querySelector('.nx-glyph')?.getBoundingClientRect() ?? el.getBoundingClientRect()
    pending.current = item.run
    if (item.id === 'mayor' || item.id === 'explore' || item.id === 'real') {
      onPrepareMap()
      // The big way in gets the full trailer treatment
      playCinematic('braam')
      playCinematic('hit')
    }
    playCinematic('whoosh')
    playSound('launch')
    setLaunch({ id: item.id, x: glyph.left + glyph.width / 2, y: glyph.top + glyph.height / 2 })
  }

  const changeSound = (off: boolean) => {
    setMuted(off)
    if (!off) startGameMusic()
  }

  const playHint = !started
    ? t('menuPlayNew')
    : state?.over
      ? t('menuPlayOver')
      : tf('menuPlayContinue', { week: state?.week ?? 1, level: state?.level ?? 1, levelName: t(levelName(state?.level ?? 1)) })

  const items: Item[] = [
    ...(mode === 'pause'
      ? [{ id: 'resume', glyph: 'resume' as const, label: t('menuResume'), hint: `${t('menuResumeHint')} · ${tf('menuNowAs', { role: t(role) })}`, leaves: true, run: onResume }]
      : []),
    { id: 'mayor', glyph: 'mayor', label: t('menuPlay'), hint: playHint, leaves: true, accent: 'gold', run: state?.over ? onNewTerm : onPlay },
    { id: 'real', glyph: 'explore', label: t('menuReal'), hint: t('menuRealHint'), leaves: true, accent: 'gold', run: () => { setLiveMode(true); onExplore() } },
    { id: 'explore', glyph: 'explore', label: t('menuExplore'), hint: t('menuExploreHint'), leaves: true, accent: 'pale', run: () => { setLiveMode(false); onExplore() } },
    ...(started && !state?.over
      ? [{ id: 'newTerm', glyph: 'newTerm' as const, label: t('menuNewTerm'), hint: t('menuNewTermHint'), run: () => setScreen('confirmTerm') }]
      : []),
    { id: 'multiplayer', glyph: 'multiplayer', label: t('menuMultiplayer'), hint: t('menuMultiplayerHint'), leaves: true, accent: 'pale', run: () => window.location.assign('#multiplayer') },
    { id: 'collection', glyph: 'collection', label: t('menuCollection'), hint: tf('menuCollectionHint', { n: earned, total: ACHIEVEMENTS.length }), run: () => setScreen('collection') },
    { id: 'jukebox', glyph: 'jukebox', label: t('menuJukebox'), hint: t('menuJukeboxHint'), run: () => setScreen('jukebox') },
    { id: 'how', glyph: 'how', label: t('menuHowTo'), hint: t('menuHowToHint'), run: () => setScreen('how') },
    { id: 'settings', glyph: 'settings', label: t('menuSettings'), hint: t('menuSettingsHint'), run: () => setScreen('settings') },
    { id: 'about', glyph: 'about', label: t('menuAbout'), hint: t('menuAboutHint'), run: () => setScreen('about') },
    ...(mode === 'start' ? [{ id: 'admin', glyph: 'admin' as const, label: t('menuAdmin'), hint: t('menuAdminHint'), run: () => window.location.assign('#admin') }] : []),
  ]

  const onKeyDown = (e: KeyboardEvent) => {
    if (launch) {
      e.preventDefault()
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (screen === 'confirmReset' || screen === 'confirmDemo') setScreen('settings')
      else if (screen !== 'main') setScreen('main')
      else if (mode === 'pause') onResume()
      return
    }
    const focusables = [...(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled)') ?? [])]
    const i = focusables.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'Tab') {
      // Keep focus inside the menu.
      if (!focusables.length) return
      const next = e.shiftKey ? (i <= 0 ? focusables.length - 1 : i - 1) : (i === focusables.length - 1 ? 0 : i + 1)
      e.preventDefault()
      focusables[next].focus()
    } else if (screen === 'main' && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End')) {
      // Arrow keys walk the options, like a game menu.
      const options = [...(root.current?.querySelectorAll<HTMLElement>('.nx-item') ?? [])]
      if (!options.length) return
      const at = options.indexOf(document.activeElement as HTMLElement)
      const next = e.key === 'Home' ? 0
        : e.key === 'End' ? options.length - 1
          : e.key === 'ArrowDown' ? (at + 1) % options.length
            : (at <= 0 ? options.length - 1 : at - 1)
      e.preventDefault()
      options[next].focus()
    }
  }

  const style = launch ? ({ '--ix': `${launch.x}px`, '--iy': `${launch.y}px` } as CSSProperties) : undefined
  const activeIndex = Math.max(0, items.findIndex((item) => item.id === active))
  const activeItem = items[activeIndex]

  return (
    <div
      ref={root}
      className={`nx-menu nx-${mode} ${launch ? 'nx-launching' : ''} ${screen === 'main' ? '' : 'nx-sub-open'} ${intro === 'playing' ? 'nx-intro-on' : ''}`}
      style={style}
      onKeyDown={onKeyDown}
      role="dialog"
      aria-modal="true"
      aria-labelledby="menu-title"
    >
      <div className="nx-shade" aria-hidden />
      <Starfield density={mode === 'start' ? 1 : 0.6} animated={mode === 'start' && !launch} />
      <div className="nx-horizon" aria-hidden />
      {mode === 'start' && screen === 'main' && activeItem && (
        <div className="nx-marquee" aria-hidden>
          <span key={activeItem.id} className="nx-marquee-text">
            <small>SC. {String(activeIndex + 1).padStart(2, '0')} <i /> TAKE 1</small>
            {activeItem.label}
          </span>
        </div>
      )}
      {mode === 'start' && <MenuSkyline />}
      <div className="nx-vignette" aria-hidden />
      {mode === 'start' && <div className="nx-curtain" aria-hidden />}

      {/* Letterbox: the screen as a cinema frame, with a running timecode */}
      <div className="nx-bar nx-bar-top" aria-hidden>
        <span className="nx-bar-coords">43°34′ N <i /> 27°50′ E <i /> <b>{t('cityCode')}</b></span>
        <span className="nx-bar-tc">
          <span className={`nx-rec ${mode === 'pause' ? 'nx-rec-paused' : ''}`} />
          <Timecode running={mode === 'start' && !still && !launch} />
        </span>
      </div>
      <div className="nx-bar nx-bar-bottom" aria-hidden>
        <span>2.39 : 1</span>
        <span>24 fps</span>
      </div>

      <div className="nx-column">
        {/* Phones scroll this part; the footer stays its own row below it. */}
        <div className="nx-scroll">
        <header className="nx-brand">
          <p className="nx-presents">
            <i aria-hidden /><span>{t('menuPresents')}</span><i aria-hidden />
          </p>
          <h1 id="menu-title" className="nx-title">
            <TitleWords text={t('appName')} />
          </h1>
          <PulseLine />
          {screen === 'main' && (
            <p className="nx-tagline">
              <span className="nx-tagline-long">{t('menuIntro')}</span>
              <span className="nx-tagline-short">{t('menuIntroShort')}</span>
            </p>
          )}
        </header>

        {screen === 'main' && (
          <nav className="nx-list" aria-label={t('menu')}>
            {items.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className={`nx-item ${item.accent ? `nx-${item.accent}` : ''} ${launch?.id === item.id ? 'nx-chosen' : ''}`}
                style={{ '--n': index } as CSSProperties}
                onClick={(e) => go(item, e.currentTarget)}
                onFocus={() => setActive(item.id)}
                onMouseEnter={(e) => {
                  if (!launch) {
                    e.currentTarget.focus({ preventScroll: true })
                    playSound('hover')
                  }
                }}
                {...(index === 0 ? { 'data-first': true } : {})}
              >
                <span className="nx-glyph-wrap">
                  <Constellation name={item.glyph} />
                  <span className="nx-ring" aria-hidden />
                </span>
                <span className="nx-text">
                  <span className="nx-label" data-text={item.label}>{item.label}</span>
                  {item.hint && <span className="nx-hint">{item.hint}</span>}
                </span>
              </button>
            ))}
          </nav>
        )}

        {screen === 'how' && (
          <SubScreen title={t('menuHowTo')} onBack={() => setScreen('main')}>
            <div className="nx-how">
              <section>
                <h3>{t('howResidentTitle')}</h3>
                <ol>
                  <li>{t('howResident1')}</li>
                  <li>{t('howResident2')}</li>
                  <li>{t('howResident3')}</li>
                  <li>{t('howResident4')}</li>
                </ol>
              </section>
              <section>
                <h3>{t('howMayorTitle')}</h3>
                <ol>
                  <li>{t('howMayor1')}</li>
                  <li>{t('howMayor2')}</li>
                  <li>{t('howMayor3')}</li>
                  <li>{t('howMayor4')}</li>
                  <li>{t('howMayor5')}</li>
                  <li>{t('howMayor6')}</li>
                  <li>{t('howMayor7')}</li>
                  <li>{t('howMayor8')}</li>
                </ol>
              </section>
            </div>
            {started && state && !state.over && (
              <div className="nx-how-replay">
                <button
                  type="button"
                  className="nx-link nx-gold-link"
                  onClick={(e) => {
                    mayor.replayTutorial()
                    go({ id: 'mayor', glyph: 'mayor', label: t('tutReplay'), leaves: true, run: onPlay }, e.currentTarget)
                  }}
                >
                  {t('tutReplay')}
                </button>
                <p className="nx-note">{t('tutReplayHint')}</p>
              </div>
            )}
            <p className="nx-note">{t('howShortcuts')}</p>
          </SubScreen>
        )}

        {screen === 'collection' && (
          <SubScreen title={t('menuCollection')} onBack={() => setScreen('main')}>
            <Suspense fallback={null}><CollectionSky /></Suspense>
          </SubScreen>
        )}

        {screen === 'jukebox' && (
          <SubScreen title={t('menuJukebox')} onBack={() => setScreen('main')} className="nx-jukebox-screen">
            <Suspense fallback={null}><Jukebox /></Suspense>
          </SubScreen>
        )}

        {screen === 'settings' && (
          <SubScreen title={t('menuSettings')} onBack={() => setScreen('main')}>
            <div className="nx-settings">
              <SettingRow icon={Languages} label={t('settingsLanguage')}>
                <TextToggle
                  options={[{ id: 'bg', label: 'Български' }, { id: 'en', label: 'English' }]}
                  value={lang}
                  onChange={(id) => setLang(id as 'bg' | 'en')}
                  label={t('settingsLanguage')}
                />
              </SettingRow>
              <SettingRow icon={muted ? VolumeX : Volume2} label={t('settingsSound')}>
                <TextToggle
                  options={[{ id: 'on', label: t('settingsOn') }, { id: 'off', label: t('settingsOff') }]}
                  value={muted ? 'off' : 'on'}
                  onChange={(id) => changeSound(id === 'off')}
                  label={t('settingsSound')}
                />
              </SettingRow>
              <SettingRow icon={Music2} label={t('musicStyle')} hint={t('musicStyleHint')}>
                <TextToggle
                  options={[{ id: 'normal', label: t('musicStyleNormal') }, { id: 'rock', label: t('musicStyleRock') }]}
                  value={musicStyle}
                  onChange={(id) => setMusicStyle(id === 'rock' ? 'rock' : 'normal')}
                  label={t('musicStyle')}
                />
              </SettingRow>
              <SettingRow icon={Sparkles} label={t('settingsMotion')} hint={t('settingsMotionHint')}>
                <TextToggle
                  options={[{ id: 'full', label: t('settingsMotionFull') }, { id: 'calm', label: t('settingsMotionCalm') }]}
                  value={motion}
                  onChange={(id) => setMotion(id === 'calm' ? 'calm' : 'full')}
                  label={t('settingsMotion')}
                />
              </SettingRow>
              <SettingRow icon={Gauge} label={t('settingsGraphics')} hint={t('settingsGraphicsHint')}>
                <TextToggle
                  options={[
                    { id: 'max', label: t('settingsGraphicsMax') },
                    { id: 'high', label: t('settingsGraphicsHigh') },
                    { id: 'low', label: t('settingsGraphicsLow') },
                  ]}
                  value={graphics}
                  onChange={(id) => setGraphics(id as GraphicsPreset)}
                  label={t('settingsGraphics')}
                />
              </SettingRow>
              <SettingRow icon={Sparkles} label={t('settingsCinema')} hint={t('settingsCinemaHint')}>
                <TextToggle
                  options={[{ id: 'all', label: t('settingsCinemaAll') }, { id: 'major', label: t('settingsCinemaMajor') }, { id: 'off', label: t('settingsOff') }]}
                  value={cinemaLevel}
                  onChange={(id) => setCinemaLevel(id as CinemaLevel)}
                  label={t('settingsCinema')}
                />
              </SettingRow>
              <SettingRow icon={Gauge} label={t('settingsDev')} hint={t('settingsDevHint')}>
                <TextToggle
                  options={[{ id: 'on', label: t('settingsOn') }, { id: 'off', label: t('settingsOff') }]}
                  value={devMode ? 'on' : 'off'}
                  onChange={(id) => setDevMode(id === 'on')}
                  label={t('settingsDev')}
                />
              </SettingRow>
              <SettingRow icon={CloudRain} label={t('settingsWeatherFx')} hint={t('settingsWeatherFxHint')}>
                <TextToggle
                  options={[{ id: 'on', label: t('settingsOn') }, { id: 'off', label: t('settingsOff') }]}
                  value={weatherFx ? 'on' : 'off'}
                  onChange={(id) => setWeatherFx(id === 'on')}
                  label={t('settingsWeatherFx')}
                />
              </SettingRow>
              <SettingRow icon={popupsEnabled ? Bell : BellOff} label={t('settingsPopups')} hint={t('settingsPopupsHint')}>
                <TextToggle
                  options={[{ id: 'on', label: t('settingsOn') }, { id: 'off', label: t('settingsOff') }]}
                  value={popupsEnabled ? 'on' : 'off'}
                  onChange={(id) => onTogglePopups(id === 'on')}
                  label={t('settingsPopups')}
                />
              </SettingRow>
              <SettingRow icon={Presentation} label={t('settingsDemo')} hint={t('settingsDemoHint')}>
                <button type="button" className="nx-link nx-gold-link" onClick={() => setScreen('confirmDemo')}>{t('settingsDemoButton')}</button>
              </SettingRow>
              <SettingRow icon={Trash2} label={t('settingsReset')} hint={t('settingsResetHint')}>
                <button type="button" className="nx-link nx-danger" onClick={() => setScreen('confirmReset')}>{t('settingsResetButton')}</button>
              </SettingRow>
            </div>
          </SubScreen>
        )}

        {screen === 'about' && (
          <SubScreen title={t('menuAbout')} onBack={() => setScreen('main')}>
            <div className="nx-prose">
              <p>{t('aboutText')}</p>
              <p>{t('aboutHow')}</p>
              <p className="nx-note">{t('aboutData')}</p>
              <p className="nx-note">{t('aboutStorage')}</p>
              <p>{tf('musicCredit', { name: MUSIC_CREDIT[lang] })}</p>
            </div>
          </SubScreen>
        )}

        {screen === 'confirmDemo' && (
          <SubScreen title={t('settingsDemo')} onBack={() => setScreen('settings')}>
            <p className="nx-prose">{t('settingsDemoConfirm')}</p>
            <div className="nx-actions">
              <button type="button" className="nx-link" onClick={() => setScreen('settings')}>{t('cancel')}</button>
              <button type="button" className="nx-link nx-gold-link" onClick={onStartDemo}>{t('settingsDemoButton')}</button>
            </div>
          </SubScreen>
        )}

        {screen === 'confirmTerm' && (
          <SubScreen title={t('menuNewTerm')} onBack={() => setScreen('main')}>
            <p className="nx-prose">{t('menuNewTermConfirm')}</p>
            <div className="nx-actions">
              <button type="button" className="nx-link" onClick={() => setScreen('main')}>{t('cancel')}</button>
              <button type="button" className="nx-link nx-gold-link" onClick={onNewTerm}>{t('menuYes')}</button>
            </div>
          </SubScreen>
        )}

        {screen === 'confirmReset' && (
          <SubScreen title={t('settingsReset')} onBack={() => setScreen('settings')}>
            <p className="nx-prose">{t('settingsResetConfirm')}</p>
            <div className="nx-actions">
              <button type="button" className="nx-link" onClick={() => setScreen('settings')}>{t('cancel')}</button>
              <button type="button" className="nx-link nx-danger" onClick={resetEverything}>{t('menuYes')}</button>
            </div>
          </SubScreen>
        )}

        </div>

        <footer className="nx-footer">
          <div className="nx-footer-toggles">
            <div className="nx-lang" role="group" aria-label={t('language')}>
              {(['bg', 'en'] as const).map((l) => (
                <button key={l} type="button" className={lang === l ? 'active' : ''} onClick={() => { startGameMusic(); setLang(l) }} aria-pressed={lang === l}>
                  {t(`langCode_${l}`)}
                </button>
              ))}
            </div>
            <button type="button" className="nx-sound" onClick={() => changeSound(!muted)} aria-pressed={!muted} aria-label={t(muted ? 'soundOn' : 'soundOff')}>
              {muted ? <VolumeX size={14} aria-hidden /> : <Volume2 size={14} aria-hidden />}
              <span>{t(muted ? 'settingsOff' : 'settingsOn')}</span>
            </button>
            {mode === 'start' && !muted && screen !== 'jukebox' && <TitleMusicButton onOpenJukebox={() => setScreen('jukebox')} />}
            <a className="nx-sound" href="/presentation/" target="_blank" rel="noopener">
              <Presentation size={14} aria-hidden />
              <span>{t('menuPresentation')}</span>
            </a>
          </div>
          <span className="nx-keys" aria-hidden>{t('menuKeysHint')}</span>
          <span className="nx-credit">{t('menuFooter')}</span>
        </footer>
      </div>
      <div className="nx-flash" aria-hidden />
      <div className="nx-streak" aria-hidden />
      {intro !== 'off' && <CinemaIntro onReveal={() => setIntro('revealing')} onDone={() => setIntro('off')} />}
      {/* Projector wear: dust specks, a scratch now and then, a faint flicker */}
      <div className="nx-dust" aria-hidden><i /><i /><i /><b /></div>
      <div className="nx-grain" aria-hidden />
    </div>
  )
}

/** SMPTE timecode at 24 frames a second, starting at the broadcast "programme start" of 01:00:00:00. */
function Timecode({ running }: { running: boolean }) {
  const el = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const node = el.current
    if (!running || !node) return
    const start = performance.now()
    let frame = 0
    let shown = -1
    const tick = (now: number) => {
      const f = Math.floor(((now - start) / 1000) * 24)
      if (f !== shown) {
        shown = f
        node.textContent = formatTimecode(f)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [running])
  return <span ref={el} className="nx-tc">{formatTimecode(0)}</span>
}

function formatTimecode(frames: number) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const s = Math.floor(frames / 24)
  return `${pad(1 + Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}:${pad(frames % 24)}`
}

function titleMusicControl() {
  const { status, volume } = getMusicState()
  return volume === 0 ? 'volume' : status
}

function TitleMusicButton({ onOpenJukebox }: { onOpenJukebox: () => void }) {
  const { t } = useLang()
  const status = useSyncExternalStore(subscribeMusic, titleMusicControl)
  const active = status === 'playing' || status === 'loading'
  const Icon = status === 'volume' ? Volume2 : active ? Pause : Music2
  const text = t(status === 'volume' ? 'musicVolume' : active ? 'musicPause' : 'musicPlay')
  return (
    <button type="button" className="nx-sound nx-title-music" onClick={status === 'volume' ? onOpenJukebox : toggleMusicPlayback}>
      <Icon size={14} aria-hidden />
      <span>{text}</span>
    </button>
  )
}

/** The title, word by word, so each word can rise in on its own beat. */
function TitleWords({ text }: { text: string }) {
  const words = text.split(' ')
  return (
    <>
      {words.map((word, i) => (
        <span key={i} className={`nx-word ${i === 0 ? 'nx-word-lead' : ''}`} style={{ '--w': i } as CSSProperties}>
          {word}{i < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </>
  )
}

/** A heartbeat line under the title that turns into the skyline of a city: the "pulse" of Dobrich. */
function PulseLine() {
  const d = 'M0 30 H70 L78 30 L86 12 L94 46 L102 22 L108 30 H150 V22 H162 V14 H176 V26 H188 V8 H198 V30 H232 L240 30 L248 18 L256 40 L262 30 H300 V20 H314 V28 H326 V16 H338 V30 H420'
  return (
    <svg className="nx-pulse" viewBox="0 0 420 50" preserveAspectRatio="none" aria-hidden>
      <path className="nx-pulse-base" d={d} pathLength={1} />
      <path className="nx-pulse-beat" d={d} pathLength={1} />
    </svg>
  )
}

function resetEverything() {
  try {
    localStorage.clear()
  } catch {
    // Nothing saved, nothing to clear.
  }
  window.location.hash = ''
  window.location.reload()
}

function SubScreen({ title, onBack, children, className = '' }: { title: string; onBack: () => void; children: ReactNode; className?: string }) {
  const { t } = useLang()
  return (
    <section className={`nx-sub ${className}`}>
      <button type="button" className="nx-back" onClick={onBack} data-first>
        <span className="nx-back-glyph"><Constellation name="back" /></span>
        <span>{t('menuBack')}</span>
      </button>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function SettingRow({ icon: Icon, label, hint, children }: { icon: LucideIcon; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="nx-setting">
      <Icon size={16} className="nx-setting-icon" aria-hidden />
      <div className="nx-setting-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  )
}

/** "Български / English": plain words, the chosen one lit and underlined. */
function TextToggle({ options, value, onChange, label }: { options: { id: string; label: string }[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div className="nx-toggle" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className={value === o.id ? 'active' : ''} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
