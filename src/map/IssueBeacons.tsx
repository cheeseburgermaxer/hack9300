import { Check, Wrench } from 'lucide-react'
import { Marker, type Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { CATEGORIES, STATUS_COLORS } from '../config'
import { useLang } from '../i18n'
import type { Issue } from '../types'
import './beacons.css'

// Reports drawn as game-style beacons standing on the city: a glass pin with the category
// icon, a pulsing ring on the ground and a beam of light that grows with the votes.
// They are DOM markers, so their animation is pure CSS and never makes the map redraw.

interface Props {
  map: RefObject<MapLibreMap | null>
  ready: boolean
  issues: Issue[]
  selectedId: string | null
  suggestedId?: string | null
  visible: boolean
  /** While a spot is being picked for a new report, beacons let clicks through to the map. */
  passive: boolean
  onSelect: (id: string) => void
}

export function IssueBeacons({ map, ready, issues, selectedId, suggestedId = null, visible, passive, onSelect }: Props) {
  const { issueTitle, t } = useLang()
  const markers = useRef(new Map<string, Marker>())
  const [nodes, setNodes] = useState<ReadonlyMap<string, HTMLElement>>(new Map())
  const ids = issues.map((i) => i.id).join('|')

  // One marker per report; created and removed as reports come and go.
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const wanted = new Set(issues.map((i) => i.id))
    let changed = false
    for (const [id, marker] of markers.current) {
      if (wanted.has(id)) continue
      marker.remove()
      markers.current.delete(id)
      changed = true
    }
    for (const issue of issues) {
      const existing = markers.current.get(issue.id)
      if (existing) {
        existing.setLngLat([issue.lon, issue.lat])
        continue
      }
      const el = document.createElement('div')
      el.className = 'beacon-anchor'
      const marker = new Marker({ element: el, anchor: 'bottom' }).setLngLat([issue.lon, issue.lat]).addTo(m)
      markers.current.set(issue.id, marker)
      changed = true
    }
    if (changed) setNodes(new Map([...markers.current].map(([id, mk]) => [id, mk.getElement()])))
    // issues is read for positions; the id list decides when markers change.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, ready, map])

  // Selected beacons rise above the rest; hidden ones (data views without reports) fade out.
  useEffect(() => {
    for (const [id, marker] of markers.current) {
      const el = marker.getElement()
      el.classList.toggle('beacon-anchor-selected', id === selectedId)
      el.classList.toggle('beacon-anchor-hidden', !visible)
    }
  }, [nodes, selectedId, visible])

  useEffect(() => () => {
    for (const marker of markers.current.values()) marker.remove()
    markers.current.clear()
  }, [])

  // Depth: beacons far up the screen are smaller and sit behind nearer ones.
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const container = m.getContainer()
    let frame = 0
    const layout = () => {
      frame = 0
      const h = container.clientHeight || 1
      const zoom = m.getZoom()
      const zoomScale = Math.min(1.08, Math.max(0.5, 0.5 + (zoom - 13) * 0.16))
      for (const marker of markers.current.values()) {
        const el = marker.getElement()
        const p = m.project(marker.getLngLat())
        const depth = Math.min(1, Math.max(0, p.y / h))
        // Coarse steps, written only when they change: each write restyles the beacon.
        const z = String(Math.round(p.y / 8))
        const scale = (Math.round(zoomScale * (0.62 + depth * 0.48) * 50) / 50).toFixed(2)
        if (el.style.zIndex !== z) el.style.zIndex = z
        if (el.style.getPropertyValue('--depth') !== scale) el.style.setProperty('--depth', scale)
      }
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(layout)
    }
    m.on('move', schedule)
    m.on('resize', schedule)
    schedule()
    return () => {
      cancelAnimationFrame(frame)
      m.off('move', schedule)
      m.off('resize', schedule)
    }
  }, [map, ready, nodes])

  return (
    <>
      {issues.map((issue) => {
        const el = nodes.get(issue.id)
        if (!el) return null
        return createPortal(
          <Beacon
            issue={issue}
            title={issueTitle(issue)}
            votesLabel={t('votes')}
            selected={issue.id === selectedId}
            suggested={issue.id === suggestedId}
            visible={visible}
            passive={passive}
            onSelect={onSelect}
          />,
          el,
          issue.id,
        )
      })}
    </>
  )
}

function Beacon({ issue, title, votesLabel, selected, suggested, visible, passive, onSelect }: {
  issue: Issue
  title: string
  votesLabel: string
  selected: boolean
  suggested: boolean
  visible: boolean
  passive: boolean
  onSelect: (id: string) => void
}) {
  const { color, icon: Icon } = CATEGORIES[issue.category]
  const status = STATUS_COLORS[issue.status]
  const open = issue.status !== 'fixed'
  // A clear order: every open report gets a pin; only well-supported ones get a beam of light,
  // and only the hottest (and the selected one) pulse, so the eye goes where the city hurts most.
  const hot = open && issue.votes >= 15
  const beam = !open ? 0 : selected ? Math.min(120, 70 + issue.votes * 2) : issue.votes >= 6 ? Math.min(70, 24 + issue.votes * 2) : 0
  const style = { '--c': color, '--s': status, '--beam': `${beam}px` } as CSSProperties

  return (
    <button
      type="button"
      data-beacon={issue.id}
      className={`beacon beacon-${issue.status} ${selected ? 'is-selected' : ''} ${suggested ? 'is-suggested' : ''} ${hot ? 'is-hot' : ''} ${passive ? 'is-passive' : ''}`}
      style={style}
      tabIndex={visible && !passive ? 0 : -1}
      aria-hidden={!visible}
      aria-label={`${title} · ${issue.votes} ${votesLabel}`}
      onClick={(e) => {
        e.stopPropagation()
        onSelect(issue.id)
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <span className="beacon-ground" aria-hidden>
        <i />
        <i />
      </span>
      {beam > 0 && <span className="beacon-beam" aria-hidden />}
      <span className="beacon-pin" aria-hidden>
        <span className="beacon-face">
          {issue.status === 'fixed' ? <Check size={15} strokeWidth={3} /> : <Icon size={15} strokeWidth={2.2} />}
        </span>
        {issue.status === 'in_progress' && (
          <span className="beacon-work"><Wrench size={9} strokeWidth={2.6} /></span>
        )}
        {open && issue.votes > 0 && <span className="beacon-votes">{issue.votes}</span>}
      </span>
      <span className="beacon-label" aria-hidden>{title}</span>
    </button>
  )
}
