import {
  ArrowLeft,
  Bell,
  BellOff,
  BookOpen,
  ChevronRight,
  Info,
  Landmark,
  Languages,
  Map as MapIcon,
  Play,
  RotateCcw,
  Settings,
  Trash2,
  Volume2,
  VolumeX,
  type LucideIcon,
} from 'lucide-react'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { levelName } from '../game/progress'
import { setMuted, useMuted } from '../game/sound'
import type { Mayor } from '../game/useMayor'
import { useLang } from '../i18n'
import type { Role } from '../types'

type Screen = 'main' | 'how' | 'settings' | 'about' | 'confirmTerm' | 'confirmReset'

interface Props {
  /** "start" when the app opens, "pause" when opened from the map (shows Resume) */
  mode: 'start' | 'pause'
  role: Role
  mayor: Mayor
  popupsEnabled: boolean
  onTogglePopups: (on: boolean) => void
  onResume: () => void
  onExplore: () => void
  onPlay: () => void
  onNewTerm: () => void
}

/** The title screen and pause menu, over the slowly turning city. */
export function MainMenu({ mode, role, mayor, popupsEnabled, onTogglePopups, onResume, onExplore, onPlay, onNewTerm }: Props) {
  const { t, tf, lang, setLang } = useLang()
  const muted = useMuted()
  const [screen, setScreen] = useState<Screen>('main')
  const card = useRef<HTMLDivElement>(null)
  const state = mayor.state
  const started = Boolean(state?.introShown)

  // Move focus to the first button of every screen.
  useLayoutEffect(() => {
    card.current?.querySelector<HTMLElement>('button, a[href]')?.focus({ preventScroll: true })
  }, [screen])

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (screen !== 'main') setScreen('main')
      else if (mode === 'pause') onResume()
    } else if (e.key === 'Tab') {
      // Keep focus inside the menu.
      const items = [...(card.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? [])]
      if (!items.length) return
      const i = items.indexOf(document.activeElement as HTMLElement)
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : (i === items.length - 1 ? 0 : i + 1)
      e.preventDefault()
      items[next].focus()
    }
  }

  const playHint = !started
    ? t('menuPlayNew')
    : state?.over
      ? t('menuPlayOver')
      : tf('menuPlayContinue', { week: state?.week ?? 1, level: state?.level ?? 1, levelName: t(levelName(state?.level ?? 1)) })

  return (
    <div className={`menu-backdrop menu-${mode}`} onKeyDown={onKeyDown}>
      <div ref={card} className="menu-card" role="dialog" aria-modal="true" aria-labelledby="menu-title">
        <header className="menu-brand">
          <div className="menu-logo" aria-hidden>{t('cityCode')}</div>
          <div>
            <h1 id="menu-title">{t('appName')}</h1>
            <p className="menu-tagline">{t('appTagline')}</p>
          </div>
        </header>

        {screen === 'main' && (
          <>
            <p className="menu-intro">{t('menuIntro')}</p>
            <nav className="menu-list" aria-label={t('menu')}>
              {mode === 'pause' && (
                <MenuButton icon={Play} title={t('menuResume')} hint={`${t('menuResumeHint')} · ${tf('menuNowAs', { role: t(role) })}`} onClick={onResume} primary />
              )}
              <MenuButton icon={MapIcon} title={t('menuExplore')} hint={t('menuExploreHint')} onClick={onExplore} primary={mode === 'start'} />
              <MenuButton icon={Landmark} title={t('menuPlay')} hint={playHint} onClick={state?.over ? onNewTerm : onPlay} gold />
              {started && !state?.over && (
                <MenuButton icon={RotateCcw} title={t('menuNewTerm')} hint={t('menuNewTermHint')} onClick={() => setScreen('confirmTerm')} />
              )}
              <MenuButton icon={BookOpen} title={t('menuHowTo')} hint={t('menuHowToHint')} onClick={() => setScreen('how')} />
              <MenuButton icon={Settings} title={t('menuSettings')} hint={t('menuSettingsHint')} onClick={() => setScreen('settings')} />
              <MenuButton icon={Info} title={t('menuAbout')} onClick={() => setScreen('about')} />
            </nav>
          </>
        )}

        {screen === 'how' && (
          <SubScreen title={t('menuHowTo')} onBack={() => setScreen('main')}>
            <div className="how-grid">
              <section>
                <h3><MapIcon size={16} aria-hidden /> {t('howResidentTitle')}</h3>
                <ol>
                  <li>{t('howResident1')}</li>
                  <li>{t('howResident2')}</li>
                  <li>{t('howResident3')}</li>
                  <li>{t('howResident4')}</li>
                </ol>
              </section>
              <section>
                <h3><Landmark size={16} aria-hidden /> {t('howMayorTitle')}</h3>
                <ol>
                  <li>{t('howMayor1')}</li>
                  <li>{t('howMayor2')}</li>
                  <li>{t('howMayor3')}</li>
                  <li>{t('howMayor4')}</li>
                </ol>
              </section>
            </div>
            <p className="muted small">{t('howShortcuts')}</p>
          </SubScreen>
        )}

        {screen === 'settings' && (
          <SubScreen title={t('menuSettings')} onBack={() => setScreen('main')}>
            <div className="settings-list">
              <SettingRow icon={Languages} label={t('settingsLanguage')}>
                <Toggle
                  options={[{ id: 'bg', label: 'Български' }, { id: 'en', label: 'English' }]}
                  value={lang}
                  onChange={(id) => setLang(id as 'bg' | 'en')}
                  label={t('settingsLanguage')}
                />
              </SettingRow>
              <SettingRow icon={muted ? VolumeX : Volume2} label={t('settingsSound')}>
                <Toggle
                  options={[{ id: 'on', label: t('settingsOn') }, { id: 'off', label: t('settingsOff') }]}
                  value={muted ? 'off' : 'on'}
                  onChange={(id) => setMuted(id === 'off')}
                  label={t('settingsSound')}
                />
              </SettingRow>
              <SettingRow icon={popupsEnabled ? Bell : BellOff} label={t('settingsPopups')} hint={t('settingsPopupsHint')}>
                <Toggle
                  options={[{ id: 'on', label: t('settingsOn') }, { id: 'off', label: t('settingsOff') }]}
                  value={popupsEnabled ? 'on' : 'off'}
                  onChange={(id) => onTogglePopups(id === 'on')}
                  label={t('settingsPopups')}
                />
              </SettingRow>
              <SettingRow icon={Trash2} label={t('settingsReset')} hint={t('settingsResetHint')}>
                <button type="button" className="btn btn-danger" onClick={() => setScreen('confirmReset')}>{t('settingsResetButton')}</button>
              </SettingRow>
            </div>
          </SubScreen>
        )}

        {screen === 'about' && (
          <SubScreen title={t('menuAbout')} onBack={() => setScreen('main')}>
            <p>{t('aboutText')}</p>
            <p>{t('aboutHow')}</p>
            <p className="muted small">{t('aboutData')}</p>
            <p className="muted small">{t('aboutStorage')}</p>
          </SubScreen>
        )}

        {screen === 'confirmTerm' && (
          <SubScreen title={t('menuNewTerm')} onBack={() => setScreen('main')}>
            <p>{t('menuNewTermConfirm')}</p>
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => setScreen('main')}>{t('cancel')}</button>
              <button type="button" className="btn btn-gold" onClick={onNewTerm}><RotateCcw size={15} aria-hidden /> {t('menuYes')}</button>
            </div>
          </SubScreen>
        )}

        {screen === 'confirmReset' && (
          <SubScreen title={t('settingsReset')} onBack={() => setScreen('settings')}>
            <p>{t('settingsResetConfirm')}</p>
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => setScreen('settings')}>{t('cancel')}</button>
              <button type="button" className="btn btn-danger" onClick={resetEverything}><Trash2 size={15} aria-hidden /> {t('menuYes')}</button>
            </div>
          </SubScreen>
        )}

        <footer className="menu-footer">
          <span>{t('menuFooter')}</span>
          <div className="lang-toggle" role="group" aria-label={t('language')}>
            {(['bg', 'en'] as const).map((l) => (
              <button key={l} type="button" className={lang === l ? 'active' : ''} onClick={() => setLang(l)} aria-pressed={lang === l}>
                {t(`langCode_${l}`)}
              </button>
            ))}
          </div>
        </footer>
      </div>
    </div>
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

function MenuButton({ icon: Icon, title, hint, onClick, primary, gold }: { icon: LucideIcon; title: string; hint?: string; onClick: () => void; primary?: boolean; gold?: boolean }) {
  return (
    <button type="button" className={`menu-btn ${primary ? 'menu-btn-primary' : ''} ${gold ? 'menu-btn-gold' : ''}`} onClick={onClick}>
      <span className="menu-btn-icon"><Icon size={20} aria-hidden /></span>
      <span className="menu-btn-text">
        <span className="menu-btn-title">{title}</span>
        {hint && <span className="menu-btn-hint">{hint}</span>}
      </span>
      <ChevronRight size={18} className="menu-btn-arrow" aria-hidden />
    </button>
  )
}

function SubScreen({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const { t } = useLang()
  return (
    <section className="menu-sub">
      <button type="button" className="link-btn menu-back" onClick={onBack}><ArrowLeft size={15} aria-hidden /> {t('menuBack')}</button>
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function SettingRow({ icon: Icon, label, hint, children }: { icon: LucideIcon; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="setting-row">
      <Icon size={18} className="setting-icon" aria-hidden />
      <div className="setting-text">
        <span>{label}</span>
        {hint && <span className="muted small">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

function Toggle({ options, value, onChange, label }: { options: { id: string; label: string }[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div className="seg-toggle" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className={value === o.id ? 'active' : ''} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
