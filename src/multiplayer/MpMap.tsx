import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import placesData from '../data/places.json'
import { districtName } from '../game/districts'
import { euro, repairPrice } from '../game/mayor'
import { urgentUnlocked } from '../game/progress'
import type { TKey } from '../i18n'
import type { CameraFocus, MapStatus } from '../map/CityMap'
import type { InfoView, Issue, Place } from '../types'
import type { CityView, MpAction } from './protocol'
import { SendToCity } from '../components/SendToCity'

const GameCinema = lazy(() => import('../cinema/GameCinema').then((x) => ({ default: x.GameCinema })))
import { useMpText } from './text'
import { Cinematic, type CinematicPlan } from './Cinematic'
import { CITY } from '../config'
import { debatePrice } from './rules'

// The shared city on the same 3D map as the solo game. Loaded only when the Map tab opens,
// so phones and the list views stay light.

const CityMap = lazy(() => import('../map/CityMap').then((m) => ({ default: m.CityMap })))
const places = placesData as Place[]
const noop = () => {}

type Run = (action: MpAction, done?: string) => Promise<Record<string, unknown> | null>

export default function MpMap({ view, pending, run, cinema = null, onCinemaDone }: { view: CityView; pending: boolean; run: Run; cinema?: CinematicPlan | null; onCinemaDone?: () => void }) {
  const { m, t, lang, issueTitle } = useMpText()
  const [selected, setSelected] = useState<string | null>(null)
  const [status, setStatus] = useState<MapStatus>('loading')
  const [layer, setLayer] = useState<InfoView>('issues')
  const [camera, setCamera] = useState<{ token: number; focus: CameraFocus | null }>({ token: 0, focus: null })
  const mapHandle = useRef<MapLibreMap | null>(null)
  // After a film: back to the usual view of the city, at the size of the tab again.
  const wasPlaying = useRef(false)
  useEffect(() => {
    const map = mapHandle.current
    if (cinema) {
      wasPlaying.current = true
      setSelected(null)
      requestAnimationFrame(() => map?.resize())
    } else if (wasPlaying.current && map) {
      wasPlaying.current = false
      requestAnimationFrame(() => {
        map.resize()
        map.flyTo({ center: CITY.center, zoom: CITY.zoom, pitch: CITY.pitch, bearing: CITY.bearing, duration: 1400, essential: true })
      })
    }
  }, [cinema])

  // The map reads plain reports; the shared city's extra fields stay out of it.
  const issues = useMemo<Issue[]>(() => view.issues.map((i) => ({
    id: i.id, category: i.category, lat: i.lat, lon: i.lon, status: i.status, votes: i.votes, createdAt: i.createdAt, photo: null, demo: true,
    ...(i.note ? { note: i.note } : {}),
  })), [view.issues])
  const issue = view.issues.find((i) => i.id === selected) ?? null
  const priority = view.ballot?.priority.find((p) => p.issueId === selected)?.votes ?? 0
  const mine = view.ballot?.myPriority === selected
  const isMayor = Boolean(view.me?.isMayor)
  const game = view.game

  return (
    <section className={`mp-map ${cinema ? 'mp-map-cinema' : ''}`} aria-label={m('tabMap')}>
      <Suspense fallback={<p className="mp-map-status">{t('mapLoading')}</p>}>
        <CityMap
          issues={issues}
          places={places}
          view={layer}
          reportMode={false}
          draftLocation={null}
          selectedIssueId={selected}
          cameraToken={camera.token}
          focus={camera.focus}
          onStatusChange={setStatus}
          onSelectIssue={setSelected}
          onPickLocation={noop}
          onSelectPlace={noop}
          detailed
          time={cinema?.time ?? 'live'}
          orbit={false}
          mapHandle={mapHandle}
          works={view.game.works}
          week={view.game.week}
        />
      </Suspense>
      {status === 'error' && <p className="mp-map-status mp-error">{t('mapError')}</p>}
      {status === 'ready' && <Suspense fallback={null}><GameCinema map={mapHandle} enabled={!cinema} /></Suspense>}
      {cinema && <Cinematic plan={cinema} map={mapHandle} onDone={() => onCinemaDone?.()} skipLabel={m('cine_skip')} />}

      {!cinema && <div className="mp-map-layers" role="group" aria-label={t('views')}>
        {(['issues', 'overview', 'buildings'] as InfoView[]).map((v) => (
          <button key={v} type="button" className={`mp-chip ${layer === v ? 'mp-on' : ''}`} onClick={() => setLayer(v)}>{t(`view_${v}` as TKey)}</button>
        ))}
      </div>}

      {issue && !cinema && (
        <div className="mp-map-card mp-card" role="dialog" aria-label={issueTitle(issue as unknown as Issue)}>
          <div className="mp-row">
            <b>{issueTitle(issue as unknown as Issue)}</b>
            <span className="mp-spacer" />
            <button type="button" className="mp-icon" aria-label={t('close')} onClick={() => setSelected(null)}>✕</button>
          </div>
          <p className="mp-dim">
            {t(districtName(issue.district))} · {t(`status_${issue.status}` as TKey)} · {m('votesShort', { n: issue.votes })} · {m('priorityVoters', { n: priority })}
            {issue.work && ` · ${m('inRepair', { week: issue.work.due })}`}
          </p>
          {issue.note && <q className="mp-quote">{issue.note}</q>}
          {view.me && <div className="mp-row">
            {issue.status === 'new' && (
              <>
                <button type="button" className={`mp-btn ${issue.supported ? 'mp-on' : ''}`} disabled={pending} aria-pressed={issue.supported}
                  onClick={() => run({ type: 'support', issueId: issue.id, on: !issue.supported })}>{issue.supported ? m('supported') : m('support')}</button>
                <button type="button" className={`mp-btn ${mine ? 'mp-on' : ''}`} disabled={pending} aria-pressed={mine}
                  onClick={() => run({ type: 'votePriority', issueId: mine ? null : issue.id })}>{mine ? m('removeVote') : m('priorityShort')}</button>
              </>
            )}
            {!issue.mine && !issue.flagged && (
              <button type="button" className="mp-icon" title={m('flag')} aria-label={m('flag')} disabled={pending} onClick={() => run({ type: 'flag', issueId: issue.id }, m('flagged'))}>⚑</button>
            )}
          </div>}
          {isMayor && issue.status === 'new' && (
            <div className="mp-row">
              <button type="button" className="mp-btn mp-primary" disabled={pending || debatePrice(repairPrice(issue as unknown as Issue, false, game.policies), issue.category, view.debate.result) > game.budget}
                onClick={() => run({ type: 'repair', issueId: issue.id, urgent: false })}>{m('repair', { cost: euro(debatePrice(repairPrice(issue as unknown as Issue, false, game.policies), issue.category, view.debate.result), lang) })}</button>
              {urgentUnlocked(game.level) && (
                <button type="button" className="mp-btn" disabled={pending || debatePrice(repairPrice(issue as unknown as Issue, true, game.policies), issue.category, view.debate.result) > game.budget}
                  onClick={() => run({ type: 'repair', issueId: issue.id, urgent: true })}>{m('repairUrgent', { cost: euro(debatePrice(repairPrice(issue as unknown as Issue, true, game.policies), issue.category, view.debate.result), lang) })}</button>
              )}
            </div>
          )}
          <button type="button" className="mp-link" onClick={() => setCamera((c) => ({ token: c.token + 1, focus: { lat: issue.lat, lon: issue.lon } }))}>{m('flyTo')}</button>
          <SendToCity report={{ ...issue, place: t(districtName(issue.district) as TKey) }} className="mp-btn" compact />
        </div>
      )}
    </section>
  )
}
