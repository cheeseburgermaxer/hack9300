import { ArrowLeftRight, Camera, CircleQuestionMark, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, Landmark, LocateFixed, Map as MapIcon, Megaphone, Moon, Newspaper, Sparkles, Sun, User, X } from 'lucide-react'
import { useEffect, useState, type Ref } from 'react'
import { weatherKind, type Weather } from '../hooks/useWeather'
import { useLang } from '../i18n'
import type { Issue, Role } from '../types'
import '../assistant/assistant.css'

interface Props {
  issues: Issue[]
  weather: Weather | null
  unreadNews: number
  newsOpen: boolean
  newsButtonRef?: Ref<HTMLButtonElement>
  onToggleNews: () => void
  onHelp: () => void
  /** Opens Dobri, the AI idea assistant */
  onAssistant: () => void
  onLocate: () => void
  locating: boolean
  role: Role
  reportMode: boolean
  reportButtonRef?: Ref<HTMLButtonElement>
  mapVisible: boolean
  onToggleReport: () => void
  onToggleRole: () => void
  onToggleMap: () => void
  onPhoto: () => void
  photoDisabled?: boolean
}

/** Bottom toolbar: city name, clock, weather, key numbers and the main tools. */
export function BottomBar({ issues, weather, unreadNews, newsOpen, newsButtonRef, onToggleNews, onHelp, onAssistant, onLocate, locating, role, reportMode, reportButtonRef, mapVisible, onToggleReport, onToggleRole, onToggleMap, onPhoto, photoDisabled }: Props) {
  const { t, tf, lang, setLang } = useLang()
  const now = useClock()
  const open = issues.filter((i) => i.status !== 'fixed').length
  const fixed = issues.length - open
  const health = issues.length ? fixed / issues.length : 0
  const locale = lang === 'bg' ? 'bg-BG' : 'en-GB'
  const reportLabel = t(reportMode ? 'cancel' : 'report')

  return (
    <footer className="bottom-bar">
      <div className="bar-section city-badge">
        <div className="city-name">{t('city')}</div>
        <div className="health" title={`${t('resolvedRate')}: ${Math.round(health * 100)} %`}>
          <span style={{ width: `${health * 100}%` }} />
        </div>
      </div>

      <div className="bar-section clock">
        <span className="time">{now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Sofia' })}</span>
        <span className="date">{now.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Sofia' })}</span>
      </div>

      {weather && (
        <div className="bar-section weather" title={t('weather')}>
          <WeatherIcon code={weather.code} isDay={weather.isDay} />
          <span>{weather.temperature.toLocaleString(locale, { style: 'unit', unit: 'celsius', unitDisplay: 'narrow', maximumFractionDigits: 0 })}</span>
        </div>
      )}

      <div className="bar-section counters">
        <span title={t('openIssues')}>
          <i className="dot" style={{ background: '#ff5a4e' }} /> {open} {t('openIssues').toLowerCase()}
        </span>
        <span title={t('fixedIssues')}>
          <i className="dot" style={{ background: '#3ddc84' }} /> {fixed} {t('fixedIssues').toLowerCase()}
        </span>
      </div>

      <div className="bar-spacer" />

      <div className="bar-section tools">
        {role === 'resident' && <button
          ref={reportButtonRef}
          className={`tool-btn report-btn ${reportMode ? 'active' : ''}`}
          onClick={onToggleReport}
          aria-label={reportLabel}
          title={reportLabel}
        >
          {reportMode ? <X size={18} /> : <Megaphone size={18} />}
          <span className="report-label">{reportLabel}</span>
          <span className="report-label-short" aria-hidden>{reportMode ? t('cancel') : t('reportShort')}</span>
        </button>}
        {/* Switches between playing as mayor and as a resident; the label says where it takes you */}
        <button
          className={`tool-btn role-btn ${role === 'mayor' ? 'mayor-on' : ''}`}
          onClick={onToggleRole}
          title={t(role === 'mayor' ? 'roleToResident' : 'roleToMayor')}
          aria-label={t(role === 'mayor' ? 'roleToResident' : 'roleToMayor')}
        >
          <span className="role-icons" aria-hidden>
            {role === 'mayor' ? <Landmark size={16} /> : <User size={16} />}
            <ArrowLeftRight size={11} className="role-swap" />
          </span>
          <span className="role-name" aria-hidden>{t(role)}</span>
          <span className="role-caption" aria-hidden>{t('roleShort')}</span>
        </button>
        <button
          type="button"
          className="tool-btn icon-only assistant-btn"
          onClick={onAssistant}
          title={`${t('assistantOpen')} (I)`}
          aria-label={t('assistantOpen')}
          aria-haspopup="dialog"
          aria-keyshortcuts="I"
        >
          <Sparkles size={18} aria-hidden />
          <span className="tool-label" aria-hidden>{t('assistantShort')}</span>
        </button>
        <button
          ref={newsButtonRef}
          type="button"
          className={`tool-btn icon-only news-btn ${newsOpen ? 'active' : ''}`}
          onClick={onToggleNews}
          aria-expanded={newsOpen}
          aria-controls={newsOpen ? 'news-inbox' : undefined}
          aria-label={unreadNews ? `${t('news')} · ${tf('newsUnread', { count: unreadNews })}` : t('news')}
          title={t('news')}
        >
          <Newspaper size={18} aria-hidden />
          <span className="tool-label" aria-hidden>{t('news')}</span>
          {unreadNews > 0 && <span className="badge-count" aria-hidden>{unreadNews > 9 ? '9+' : unreadNews}</span>}
        </button>
        <button
          type="button"
          className="tool-btn icon-only"
          onClick={() => { if (!locating) onLocate() }}
          title={t('myLocation')}
          aria-label={t('myLocation')}
          aria-busy={locating}
          aria-disabled={locating}
        >
          <LocateFixed size={18} aria-hidden className={locating ? 'pulse-icon' : ''} />
          <span className="tool-label" aria-hidden>{t('myLocationShort')}</span>
        </button>
        <button type="button" className="tool-btn icon-only" onClick={onToggleMap} title={t(mapVisible ? 'hideMap' : 'openMap')} aria-label={t(mapVisible ? 'hideMap' : 'openMap')} aria-pressed={mapVisible}>
          <MapIcon size={18} aria-hidden />
          <span className="tool-label" aria-hidden>{t(mapVisible ? 'hideMap' : 'openMap')}</span>
        </button>
        {mapVisible && <button
          type="button"
          className="tool-btn icon-only photo-btn"
          onClick={onPhoto}
          disabled={photoDisabled}
          title={`${t('photoMode')} (K)`}
          aria-label={t('photoMode')}
          aria-keyshortcuts="K"
        >
          <Camera size={18} aria-hidden />
          <span className="tool-label" aria-hidden>{t('photoModeShort')}</span>
        </button>}
        <button
          type="button"
          className="tool-btn icon-only"
          onClick={(e) => {
            e.currentTarget.focus({ preventScroll: true })
            onHelp()
          }}
          title={t('help')}
          aria-label={t('help')}
          aria-haspopup="dialog"
        >
          <CircleQuestionMark size={18} aria-hidden />
          <span className="tool-label" aria-hidden>{t('helpShort')}</span>
        </button>
        <div className="lang-toggle" role="group" aria-label={t('language')}>
          {(['bg', 'en'] as const).map((l) => (
            <button
              key={l}
              className={lang === l ? 'active' : ''}
              onClick={() => setLang(l)}
              aria-pressed={lang === l}
              aria-label={`${t(`langCode_${l}`)} · ${t(`language_${l}`)}`}
              title={t(`language_${l}`)}
            >
              {t(`langCode_${l}`)}
            </button>
          ))}
        </div>
      </div>
    </footer>
  )
}

function WeatherIcon({ code, isDay }: { code: number; isDay: boolean }) {
  const kind = weatherKind(code)
  const size = 18
  if (kind === 'clear') return isDay ? <Sun size={size} /> : <Moon size={size} />
  if (kind === 'cloudy') return <Cloud size={size} />
  if (kind === 'fog') return <CloudFog size={size} />
  if (kind === 'snow') return <CloudSnow size={size} />
  if (kind === 'storm') return <CloudLightning size={size} />
  return <CloudRain size={size} />
}

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(timer)
  }, [])
  return now
}
