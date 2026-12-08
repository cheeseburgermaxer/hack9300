import { Camera, Moon, Orbit, Sun, Sunrise, Sunset, X, type LucideIcon } from 'lucide-react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { unlock } from '../game/achievements'
import { playSound } from '../game/sound'
import { useLang, type TKey } from '../i18n'
import './photo.css'

export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night'

/** How each time of day changes the picture: a filter on the map and a coloured sky wash over it. */
const LOOKS: Record<TimeOfDay, { filter: string; wash: (g: CanvasRenderingContext2D, w: number, h: number) => void }> = {
  dawn: {
    filter: 'saturate(1.06) contrast(1.02)',
    wash: (g, w, h) => vertical(g, w, h, [[0, 'rgba(255,150,175,0.30)'], [0.5, 'rgba(255,190,120,0.12)'], [1, 'rgba(255,190,120,0)']]),
  },
  day: {
    filter: 'saturate(1.1) contrast(1.04)',
    wash: (g, w, h) => vertical(g, w, h, [[0, 'rgba(150,205,255,0.22)'], [0.45, 'rgba(150,205,255,0)']]),
  },
  dusk: {
    filter: 'saturate(1.12) contrast(1.03)',
    wash: (g, w, h) => vertical(g, w, h, [[0, 'rgba(70,35,100,0.5)'], [0.55, 'rgba(255,120,50,0.22)'], [1, 'rgba(255,160,80,0.1)']]),
  },
  night: {
    filter: 'contrast(1.08)',
    wash: (g, w, h) => vertical(g, w, h, [[0, 'rgba(10,20,70,0.55)'], [0.6, 'rgba(20,40,110,0.25)'], [1, 'rgba(255,170,80,0.08)']]),
  },
}

const TIMES: { id: TimeOfDay; icon: LucideIcon; label: TKey }[] = [
  { id: 'dawn', icon: Sunrise, label: 'photoDawn' },
  { id: 'day', icon: Sun, label: 'photoDay' },
  { id: 'dusk', icon: Sunset, label: 'photoDusk' },
  { id: 'night', icon: Moon, label: 'photoNight' },
]

function vertical(g: CanvasRenderingContext2D, w: number, h: number, stops: [number, string][]) {
  const grad = g.createLinearGradient(0, 0, 0, h)
  for (const [at, color] of stops) grad.addColorStop(at, color)
  g.fillStyle = grad
  g.fillRect(0, 0, w, h)
}

interface Props {
  map: RefObject<MapLibreMap | null>
  time: TimeOfDay
  onTime: (time: TimeOfDay) => void
  orbit: boolean
  onOrbit: (on: boolean) => void
  onClose: () => void
}

/** Photo mode: no HUD, letterbox bars, a time of day, a slow orbit, and a framed picture to save. */
export function PhotoMode({ map, time, onTime, orbit, onOrbit, onClose }: Props) {
  const { t, lang } = useLang()
  const [flash, setFlash] = useState(0)
  const [saved, setSaved] = useState(false)
  const closeRef = useRef(onClose)
  // The date on the picture: fixed when photo mode opens.
  const [today] = useState(() => new Date().toLocaleDateString(lang === 'bg' ? 'bg-BG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))

  const capture = () => {
    const m = map.current
    if (!m) return
    playSound('click')
    setFlash((n) => n + 1)
    // The map's picture is only readable during a render, so ask for one and copy it then.
    m.once('render', () => {
      const src = m.getCanvas()
      const out = document.createElement('canvas')
      out.width = src.width
      out.height = src.height
      const g = out.getContext('2d')
      if (!g) return
      const look = LOOKS[time]
      g.filter = look.filter
      g.drawImage(src, 0, 0)
      g.filter = 'none'
      g.globalAlpha = 0.5
      look.wash(g, out.width, out.height)
      g.globalAlpha = 1
      signature(g, out.width, out.height, lang)
      out.toBlob((blob) => {
        if (!blob) return
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `dobrich-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
        unlock('photographer')
        setSaved(true)
      }, 'image/png')
    })
    m.triggerRepaint()
  }
  const captureRef = useRef(capture)
  useLayoutEffect(() => {
    closeRef.current = onClose
    captureRef.current = capture
  })

  // The map itself shows the real light of the chosen time (App passes it to CityMap as lookAt);
  // only a light grade is added on top.
  useEffect(() => {
    const canvas = map.current?.getCanvas()
    if (!canvas) return
    canvas.style.filter = LOOKS[time].filter
    return () => {
      canvas.style.filter = ''
    }
  }, [map, time])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        closeRef.current()
      } else if (e.code === 'Enter' && !(target instanceof HTMLElement && target.closest('button'))) {
        e.preventDefault()
        captureRef.current()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(false), 2600)
    return () => clearTimeout(timer)
  }, [saved])

  return (
    <div className="photo-mode" data-time={time}>
      <div className="photo-wash" aria-hidden />
      <div className="photo-bar photo-bar-top" aria-hidden />
      <div className="photo-bar photo-bar-bottom" aria-hidden />
      <div className="photo-frame" aria-hidden>
        <i /><i /><i /><i />
      </div>
      <p className="photo-title" aria-hidden>
        <span>{t('appName')}</span>
        <small>{today} · 43°34′ N 27°50′ E</small>
      </p>
      {flash > 0 && <div key={flash} className="photo-flash" aria-hidden />}
      {saved && <p className="photo-saved" role="status">{t('photoSaved')}</p>}

      <div className="photo-controls" role="toolbar" aria-label={t('photoMode')}>
        <div className="photo-times" role="group" aria-label={t('photoTime')}>
          {TIMES.map(({ id, icon: Icon, label }) => (
            <button key={id} type="button" className={time === id ? 'active' : ''} aria-pressed={time === id} onClick={() => onTime(id)} title={t(label)}>
              <Icon size={16} aria-hidden />
              <span>{t(label)}</span>
            </button>
          ))}
        </div>
        <button type="button" className={`photo-orbit ${orbit ? 'active' : ''}`} aria-pressed={orbit} onClick={() => onOrbit(!orbit)} title={t('photoOrbit')}>
          <Orbit size={16} aria-hidden />
          <span>{t('photoOrbit')}</span>
        </button>
        <button type="button" className="photo-shutter" onClick={capture} title={`${t('photoCapture')} (Enter)`} aria-label={t('photoCapture')}>
          <Camera size={20} aria-hidden />
        </button>
        <button type="button" className="photo-exit" onClick={onClose} title={`${t('photoExit')} (Esc)`} aria-label={t('photoExit')}>
          <X size={16} aria-hidden />
        </button>
      </div>
    </div>
  )
}

/** The app's name and the date, small in a corner of the saved picture. */
function signature(g: CanvasRenderingContext2D, w: number, h: number, lang: string) {
  const s = Math.max(1, w / 1600)
  const x = 40 * s
  const y = h - 44 * s
  g.save()
  g.shadowColor = 'rgba(0,0,0,0.7)'
  g.shadowBlur = 12 * s
  g.fillStyle = '#efe9dc'
  g.font = `italic 600 ${Math.round(40 * s)}px "Cormorant Garamond", Georgia, serif`
  g.fillText(lang === 'bg' ? 'Пулс на Добрич' : 'Dobrich Pulse', x, y)
  g.fillStyle = '#ffb35c'
  g.font = `500 ${Math.round(14 * s)}px "JetBrains Mono", monospace`
  const date = new Date().toLocaleDateString(lang === 'bg' ? 'bg-BG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  g.fillText(`${date.toUpperCase()}  ·  43°34′ N 27°50′ E  ·  9300`, x, y + 26 * s)
  g.restore()
}
