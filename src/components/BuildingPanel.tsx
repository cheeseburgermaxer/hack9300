import { Building2, Camera, ExternalLink, Megaphone, ThumbsUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  buildingTypeLabel,
  buildingUseLabel,
  findDetails,
  floorsOf,
  loadBuildingDetails,
  type BuildingDetails,
  type SelectedBuilding,
} from '../buildings'
import { PLACE_KINDS } from '../config'
import { distanceMeters, nearestNamedPlace, placeName, roundMeters } from '../geo'
import { useLang } from '../i18n'
import { hasPhotoToken, mapillaryLink, photoLink, streetPhotos, type StreetPhoto } from '../photos'
import type { Issue, Place } from '../types'
import { CategoryIcon, StatusBadge } from './IssuePanel'
import { toLatin } from '../searchText'
import { Panel, StatRow } from './Panel'

const NEARBY_METERS = 100

interface Props {
  building: SelectedBuilding
  issues: Issue[]
  places: Place[]
  onClose: () => void
  onPickIssue: (issue: Issue) => void
  onPickPlace: (place: Place) => void
  onReportHere?: () => void
}

/** Details of a clicked building: what it is, its size, and what is happening around it. */
export function BuildingPanel({ building, issues, places, onClose, onPickIssue, onPickPlace, onReportHere }: Props) {
  const { t, tf, lang, issueTitle } = useLang()
  const info = useBuildingInfo(building)
  const locale = lang === 'bg' ? 'bg-BG' : 'en-GB'
  const num = (n: number) => n.toLocaleString(locale, { maximumFractionDigits: 0 })

  const name = info ? (lang === 'en' ? info.nameEn || (info.name && toLatin(info.name)) : info.name || info.nameEn) : undefined
  const type = buildingTypeLabel(info?.type, lang)
  const use = buildingUseLabel(info?.use, lang)
  const fallback = building.height >= 12 ? t('buildingTall') : t('building')
  const title = name || use || type || fallback
  // A second line only when it adds something to the title.
  const kind = [type ?? fallback, use].filter((x, i, all) => x && x !== title && all.indexOf(x) === i).join(' · ')
  const { floors, estimated } = floorsOf(building, info ?? null)
  const landmark = nearestNamedPlace(building.center, places, 300)

  const nearbyIssues = issues
    .filter((i) => i.status !== 'fixed')
    .map((issue) => ({ issue, meters: distanceMeters(building.center, issue) }))
    .filter((x) => x.meters <= NEARBY_METERS)
    .sort((a, b) => a.meters - b.meters)
  const nearbyPlaces = places
    .map((place) => ({ place, meters: distanceMeters(building.center, place) }))
    .filter((x) => x.meters <= NEARBY_METERS && placeName(x.place, lang))
    .sort((a, b) => a.meters - b.meters)
    .slice(0, 4)

  return (
    <Panel key={`${building.center.lat},${building.center.lon}`} title={title} icon={<Building2 size={16} />} className="building-panel" onClose={onClose} focusHeading>
      <div className="building-hero">
        <BuildingSketch floors={floors} />
        <div>
          {kind && <div className="building-kind">{kind}</div>}
          {info?.address && <div className="building-address">{lang === 'en' ? toLatin(info.address) : info.address}</div>}
          {!info?.address && landmark && (
            <div className="building-address muted">{t('buildingNear')} {placeName(landmark.place, lang)} · {tf('unitMeters', { n: roundMeters(landmark.meters) })}</div>
          )}
        </div>
      </div>

      <StreetPhotos building={building} />

      <div className="building-stats">
        <BigStat label={t('buildingHeightLabel')} value={tf('unitMeters', { n: num(building.height) })} />
        <BigStat label={t('buildingFloors')} value={`${estimated ? '≈ ' : ''}${floors}`} title={estimated ? t('buildingEstimated') : undefined} />
        <BigStat label={t('buildingFootprint')} value={tf('unitSqm', { n: num(building.areaM2) })} />
      </div>

      {info === undefined ? (
        <p className="muted small">{t('buildingLoading')}</p>
      ) : (
        <>
          {name && type && <StatRow label={t('buildingType')} value={type} />}
          {use && use !== title && <StatRow label={t('buildingInside')} value={use} />}
          {info?.year && <StatRow label={t('buildingYear')} value={info.year} />}
          {info?.address && landmark && <StatRow label={t('buildingNear')} value={placeName(landmark.place, lang)} />}
          {!name && !type && !use && <p className="muted small">{t('buildingNoDetails')}</p>}
        </>
      )}

      <h3>{tf('buildingReportsNearby', { count: nearbyIssues.length })}</h3>
      {nearbyIssues.length === 0 ? (
        <p className="muted small">{t('buildingNoReports')}</p>
      ) : (
        <ul className="issue-list building-issues">
          {nearbyIssues.slice(0, 5).map(({ issue, meters }) => (
            <li key={issue.id}>
              <button type="button" className="issue-row" onClick={() => onPickIssue(issue)}>
                <CategoryIcon category={issue.category} />
                <span className="issue-row-text">
                  <span className="issue-row-title">{issueTitle(issue)}</span>
                  <span className="issue-row-meta"><StatusBadge status={issue.status} /> · {tf('unitMeters', { n: roundMeters(meters) })}</span>
                </span>
                <span className="issue-row-votes"><ThumbsUp size={12} aria-hidden /> {issue.votes}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {nearbyPlaces.length > 0 && (
        <>
          <h3>{t('buildingPlacesNearby')}</h3>
          <ul className="building-places">
            {nearbyPlaces.map(({ place, meters }) => {
              const { color, icon: Icon } = PLACE_KINDS[place.kind]
              return (
                <li key={place.id}>
                  <button type="button" className="link-row" onClick={() => onPickPlace(place)}>
                    <Icon size={14} style={{ color }} aria-hidden />
                    <span>{placeName(place, lang)}</span>
                    <span className="muted small">{t(`place_${place.kind}`)} · {tf('unitMeters', { n: roundMeters(meters) })}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}

      <div className="btn-row building-actions">
        {onReportHere && <button type="button" className="btn btn-primary" onClick={onReportHere}>
          <Megaphone size={15} aria-hidden /> {t('buildingReportHere')}
        </button>}
        {info && (
          <a className="btn" href={`https://www.openstreetmap.org/way/${info.id}`} target="_blank" rel="noreferrer">
            <ExternalLink size={15} aria-hidden /> {t('buildingOsm')}
          </a>
        )}
      </div>
    </Panel>
  )
}

/** undefined while loading, null when OpenStreetMap has nothing about this building. */
function useBuildingInfo(building: SelectedBuilding) {
  const [result, setResult] = useState<{ for: SelectedBuilding; info: BuildingDetails | null } | null>(null)
  useEffect(() => {
    let live = true
    loadBuildingDetails()
      .then((list) => { if (live) setResult({ for: building, info: findDetails(list, building) }) })
      .catch(() => { if (live) setResult({ for: building, info: null }) })
    return () => { live = false }
  }, [building])
  return result?.for === building ? result.info : undefined
}

function BigStat({ label, value, title }: { label: string; value: string; title?: string }) {
  return (
    <div className="big-stat" title={title}>
      <span className="big-stat-value">{value}</span>
      <span className="big-stat-label">{label}</span>
    </div>
  )
}

/** A tiny drawn building with one row of windows per floor (up to 12). */
function BuildingSketch({ floors }: { floors: number }) {
  const rows = Math.min(Math.max(floors, 1), 12)
  const h = 8 + rows * 7
  return (
    <svg className="building-sketch" viewBox={`0 0 40 ${h}`} width="40" height={Math.min(h, 92)} aria-hidden>
      <rect x="2" y="2" width="36" height={h - 2} rx="2" />
      {Array.from({ length: rows }, (_, r) =>
        [0, 1, 2].map((c) => <rect key={`${r}-${c}`} className="win" x={8 + c * 9} y={6 + r * 7} width="6" height="4" rx="0.5" />),
      )}
    </svg>
  )
}

/** Real photos of the street around the building, from Mapillary. */
function StreetPhotos({ building }: { building: SelectedBuilding }) {
  const { t, tf, lang } = useLang()
  const [result, setResult] = useState<{ for: SelectedBuilding; photos: StreetPhoto[] | null } | null>(null)
  useEffect(() => {
    if (!hasPhotoToken) return
    const abort = new AbortController()
    streetPhotos(building.center, abort.signal)
      .then((photos) => setResult({ for: building, photos }))
      .catch(() => { if (!abort.signal.aborted) setResult({ for: building, photos: null }) })
    return () => abort.abort()
  }, [building])

  const link = (
    <a className="btn btn-small street-link" href={mapillaryLink(building.center)} target="_blank" rel="noreferrer">
      <Camera size={14} aria-hidden /> {t('photosOpenStreet')}
    </a>
  )
  if (!hasPhotoToken) return <div className="street-photos">{link}</div>
  const photos = result?.for === building ? result.photos : undefined
  if (photos === undefined) return <div className="street-photos street-loading" aria-busy="true">{t('photosLoading')}</div>
  if (!photos?.length) return <div className="street-photos"><p className="muted small">{t('photosNone')}</p>{link}</div>
  const [main, ...rest] = photos
  const year = (iso: string) => (iso ? new Date(iso).toLocaleDateString(lang === 'bg' ? 'bg-BG' : 'en-GB', { month: 'short', year: 'numeric' }) : '')
  return (
    <figure className="street-photos">
      <a href={photoLink(main.id)} target="_blank" rel="noreferrer" className="street-main">
        <img src={main.thumb} alt={t('photosAlt')} loading="lazy" />
      </a>
      {rest.length > 0 && (
        <div className="street-thumbs">
          {rest.map((p) => (
            <a key={p.id} href={photoLink(p.id)} target="_blank" rel="noreferrer">
              <img src={p.thumb} alt={t('photosAlt')} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      <figcaption className="muted small">
        {tf('photosCaption', { date: year(main.takenAt), meters: roundMeters(main.meters) })}
      </figcaption>
    </figure>
  )
}
