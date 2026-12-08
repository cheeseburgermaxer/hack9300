import { Building2, Crosshair, LoaderCircle, MapPin, Menu, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BottomBar } from './components/BottomBar'
import { BuildingPanel } from './components/BuildingPanel'
import { MainMenu } from './components/MainMenu'
import { AchievementToast } from './components/AchievementToast'
import { PhotoMode, type TimeOfDay } from './components/PhotoMode'
import { WeatherFx } from './fx/WeatherFx'
import { ElectionNight } from './game/ElectionNight'
import { legacyOf } from './game/mayor'
import { countBuilding, countView, countVote, unlock } from './game/achievements'
import { useAchievementWatcher } from './game/useAchievementWatcher'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { SelectedBuilding } from './buildings'
import { HelpDialog } from './components/HelpDialog'
import { IssuePanel } from './components/IssuePanel'
import { ReportForm } from './components/ReportForm'
import { SearchBox } from './components/SearchBox'
import { StatsPanel } from './components/StatsPanel'
import { ViewMenu } from './components/ViewMenu'
import { IssueStorageError, store, useIssues } from './data/issueStore'
import { Advisor } from './game/Advisor'
import { CityVoice } from './game/CityVoice'
import { MayorPanel, MayorStrip } from './game/MayorPanel'
import { PoliciesDialog } from './game/PoliciesDialog'
import { ActionsDialog } from './game/ActionsDialog'
import { useWeekClock } from './game/useWeekClock'
import { useMayor } from './game/useMayor'
import placesData from './data/places.json'
import { isInsideCity, type LatLon } from './geo'
import { useWeather } from './hooks/useWeather'
import { useLang, type TKey } from './i18n'
import { CityMap, type MapStatus } from './map/CityMap'
import type { NewsAction } from './news/news'
import { NewsInbox } from './news/NewsInbox'
import { NewsPopup } from './news/NewsPopup'
import { useNews } from './news/useNews'
import type { InfoView, Issue, IssueCategory, Place, Role } from './types'
import { photoMoment } from './map/sun'

const places = placesData as Place[]
const VIEW_ORDER: InfoView[] = ['overview', 'issues', 'places', 'buildings', 'accessibility']
const ISSUE_HASH = '#issue='
const ELECTION_KEY = 'dobrich.election.seen'

/** Reads "#issue=<id>" from the address, used by shared links. */
function issueIdFromHash(hash: string) {
  if (!hash.startsWith(ISSUE_HASH)) return null
  try {
    return decodeURIComponent(hash.slice(ISSUE_HASH.length)) || null
  } catch {
    return null
  }
}

export default function App() {
  const { t } = useLang()
  const { issues, addIssue, vote } = useIssues()
  const weather = useWeather()
  const [role, setRole] = useState<Role>('resident')
  const isMayor = role === 'mayor'
  const news = useNews(issues, weather, isMayor)

  const [view, setView] = useState<InfoView>('overview')
  const [reportMode, setReportMode] = useState(false)
  const [reportCategory, setReportCategory] = useState<IssueCategory | undefined>()
  const [draft, setDraft] = useState<LatLon | null>(null)
  const [selectedId, setSelectedId] = useState(() => {
    const id = issueIdFromHash(window.location.hash)
    return issues.find((issue) => issue.id === id)?.id ?? null
  })
  const [highlight, setHighlight] = useState<LatLon | null>(null)
  const [camera, setCamera] = useState<{ token: number; focus: LatLon | null }>(() => ({
    token: selectedId === null ? 0 : 1,
    focus: issues.find((issue) => issue.id === selectedId) ?? null,
  }))
  const [toast, setToast] = useState<TKey | null>(() => (
    selectedId === null && window.location.hash.startsWith(ISSUE_HASH) ? 'issueLinkUnavailable' : null
  ))
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading')
  const [mapAttempt, setMapAttempt] = useState(0)
  const [submitError, setSubmitError] = useState<TKey | null>(null)
  const [actionError, setActionError] = useState<TKey | null>(null)
  const [newsOpen, setNewsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [policiesOpen, setPoliciesOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  const [locating, setLocating] = useState(false)
  const [menu, setMenu] = useState<'start' | 'pause' | null>('start')
  const [building, setBuilding] = useState<SelectedBuilding | null>(null)
  const [photo, setPhoto] = useState(false)
  const [photoTime, setPhotoTime] = useState<TimeOfDay>('dusk')
  // Photo mode shows a clear sky with the real light of the chosen time of day.
  const photoLookAt = useMemo(() => (photo ? photoMoment(photoTime).getTime() : undefined), [photo, photoTime])
  const [orbit, setOrbit] = useState(false)
  const mapHandle = useRef<MapLibreMap | null>(null)
  const weekBlocked = reportMode ? 'finishReportFirst' : newsOpen ? 'closeNewsFirst' : null
  const mayor = useMayor(issues, places, isMayor, news.push, news.open, setToast, weekBlocked)
  const reportButtonRef = useRef<HTMLButtonElement>(null)
  const newsButtonRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const locationRequest = useRef<{ forReport: boolean } | null>(null)
  const lastHudFocus = useRef<HTMLElement | null>(null)
  const modalWasOpen = useRef(false)
  const pickingLocation = reportMode && !draft
  const emptyPlacesView = places.length === 0 && (view === 'places' || view === 'accessibility')
  const newsOnScreen = news.current && !menu && !reportMode && !helpOpen && !newsOpen && !policiesOpen && !actionsOpen ? news.current : null
  const modalOpen = Boolean(menu || newsOnScreen || helpOpen || policiesOpen || actionsOpen)
  // Time runs only while the mayor can see the city: pop-ups, dialogs and reporting pause it.
  const { endWeek } = mayor
  const clock = useWeekClock(
    useCallback(() => endWeek(true), [endWeek]),
    !isMayor || !mayor.state || mayor.state.over || Boolean(weekBlocked) || modalOpen,
  )
  useAchievementWatcher({ mayor, isMayor, inCity: menu === null && mapStatus === 'ready', weather })

  // Election night: shown once when a term ends, then remembered so a reload doesn't replay it.
  const [electionSeen, setElectionSeen] = useState(() => {
    try {
      return Number(localStorage.getItem(ELECTION_KEY)) || 0
    } catch {
      return 0
    }
  })
  const termOver = isMayor && mayor.state?.over ? mayor.state : null
  const election = termOver && termOver.term !== electionSeen && menu === null && !photo ? termOver : null
  const closeElection = () => {
    if (!election) return
    setElectionSeen(election.term)
    try {
      localStorage.setItem(ELECTION_KEY, String(election.term))
    } catch {
      // Not saved: it would only show again after a reload.
    }
  }
  // Collection counters: buildings opened and info views seen
  useEffect(() => {
    if (building) countBuilding(`${building.center.lat.toFixed(6)},${building.center.lon.toFixed(6)}`)
  }, [building])
  useEffect(() => {
    if (menu === null) countView(view, VIEW_ORDER.length)
  }, [view, menu])
  const selectedStatus = issues.find((issue) => issue.id === selectedId)?.status
  const { tutorial } = mayor
  useEffect(() => {
    if (isMayor && selectedStatus === 'new') tutorial('select')
  }, [isMayor, selectedStatus, selectedId, tutorial])
  const toastNotice = toast && <div className="toast" role="status">{t(toast)}</div>
  const popupItem = newsOnScreen && {
    ...newsOnScreen,
    options: newsOnScreen.options.map((option) => option.action.type === 'mayor' ? {
      ...option,
      disabledReason: mayor.choiceReason(option.action.choice, newsOnScreen.id) ?? undefined,
    } : option),
  }

  const flyTo = useCallback((focus: LatLon | null) => setCamera((c) => ({ token: c.token + 1, focus })), [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(timer)
  }, [toast])

  useLayoutEffect(() => {
    if (modalWasOpen.current && !modalOpen && document.activeElement === document.body) {
      lastHudFocus.current?.focus({ preventScroll: true })
      if (document.activeElement === document.body) newsButtonRef.current?.focus({ preventScroll: true })
    }
    modalWasOpen.current = modalOpen
  }, [modalOpen])

  useEffect(() => {
    if (pickingLocation && mapStatus === 'ready' && !modalOpen) canvasRef.current?.focus()
  }, [pickingLocation, mapStatus, modalOpen])

  const selectIssue = useCallback((id: string | null) => {
    setSelectedId(id)
    if (id !== null) setBuilding(null)
    setActionError(null)
    setHighlight(null)
    const url = new URL(window.location.href)
    if (id !== null) url.hash = `${ISSUE_HASH}${encodeURIComponent(id)}`
    else if (url.hash.startsWith(ISSUE_HASH)) url.hash = ''
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
  }, [])

  useEffect(() => {
    if (selectedId === null) return
    const onStorage = () => {
      if (store.getAll().some((issue) => issue.id === selectedId)) return
      selectIssue(null)
      setToast('issueLinkUnavailable')
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [selectIssue, selectedId])

  const cancelLocationPick = useCallback(() => {
    if (!locationRequest.current?.forReport) return
    locationRequest.current = null
    setLocating(false)
  }, [])

  const cancelReport = useCallback((restoreFocus = true) => {
    cancelLocationPick()
    setReportMode(false)
    setDraft(null)
    setSubmitError(null)
    setReportCategory(undefined)
    if (restoreFocus) reportButtonRef.current?.focus()
  }, [cancelLocationPick])

  const focusIssue = useCallback((issue: Issue) => {
    setView((current) => current === 'places' || current === 'accessibility' ? 'issues' : current)
    setHighlight(null)
    flyTo(issue)
  }, [flyTo])

  useEffect(() => {
    const onHashChange = () => {
      const { hash } = window.location
      const id = issueIdFromHash(hash)
      const issue = issues.find((item) => item.id === id)
      setSelectedId(issue?.id ?? null)
      setActionError(null)
      if (issue) {
        cancelReport(false)
        setToast(null)
        focusIssue(issue)
      } else if (hash.startsWith(ISSUE_HASH)) {
        setToast('issueLinkUnavailable')
      }
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [cancelReport, focusIssue, issues])

  useEffect(() => () => { locationRequest.current = null }, [])

  const pickReportLocation = (location: LatLon) => {
    cancelLocationPick()
    setDraft(location)
  }

  const startReport = (category?: IssueCategory) => {
    setToast(null)
    setNewsOpen(false)
    setReportCategory(category)
    setReportMode(true)
    selectIssue(null)
    setBuilding(null)
  }

  /** From a building's details: report a problem at that building. */
  const reportAtBuilding = (at: LatLon) => {
    startReport()
    setDraft(at)
  }

  const toggleReport = () => {
    if (reportMode) cancelReport()
    else if (mapStatus === 'ready') startReport()
  }

  const submitReport = (input: Parameters<typeof addIssue>[0]) => {
    setSubmitError(null)
    try {
      const issue = addIssue(input)
      setDraft(null)
      setReportMode(false)
      setReportCategory(undefined)
      selectIssue(issue.id)
      if (view !== 'overview' && view !== 'issues') setView('issues')
      setToast('thanks')
      unlock('reporter')
    } catch (error) {
      // Keep the draft open so the resident can remove the photo and retry.
      setSubmitError(storageMessage(error, Boolean(input.photo)))
    }
  }

  const saveIssueChange = (change: () => void) => {
    setActionError(null)
    try {
      change()
    } catch (error) {
      setActionError(storageMessage(error))
    }
  }

  /** From the report form: support the existing nearby report instead of adding a duplicate. */
  const supportExisting = (id: string) => {
    const issue = issues.find((item) => item.id === id)
    if (!issue) return
    try {
      vote(id)
      countVote()
    } catch (error) {
      setSubmitError(storageMessage(error))
      return
    }
    cancelReport(false)
    selectIssue(id)
    focusIssue(issue)
    setToast('supportedExisting')
  }

  const locateMe = () => {
    if (locationRequest.current) return
    const request = { forReport: pickingLocation }
    locationRequest.current = request
    const finish = () => {
      if (locationRequest.current !== request) return false
      locationRequest.current = null
      setLocating(false)
      return true
    }
    try {
      const { geolocation } = navigator
      if (!geolocation) {
        if (finish()) setToast('locationUnavailable')
        return
      }
      setToast(null)
      setLocating(true)
      geolocation.getCurrentPosition(
        (pos) => {
          if (!finish()) return
          const here = { lat: pos.coords.latitude, lon: pos.coords.longitude }
          if (!isInsideCity(here)) {
            setToast('locationOutside')
            return
          }
          if (request.forReport) setDraft(here)
          else setHighlight(here)
          flyTo(here)
        },
        (error) => {
          if (!finish()) return
          const message = error.code === 1 ? 'locationDenied' : error.code === 3 ? 'locationTimeout' : 'locationUnavailable'
          setToast(message)
        },
        { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
      )
    } catch {
      if (finish()) setToast('locationUnavailable')
    }
  }

  const pickPlace = (place: Place) => {
    if (view !== 'places' && view !== 'accessibility') setView('places')
    selectIssue(null)
    setBuilding(null)
    setHighlight(place)
    flyTo(place)
  }

  const pickIssue = (issue: Issue) => {
    selectIssue(issue.id)
    focusIssue(issue)
  }

  const closeNews = () => {
    setNewsOpen(false)
    newsButtonRef.current?.focus({ preventScroll: true })
  }

  const toggleNews = () => {
    if (newsOpen) closeNews()
    else setNewsOpen(true)
  }

  const toggleRole = () => setRole((r) => (r === 'resident' ? 'mayor' : 'resident'))

  const repair = (issue: Issue, urgent: boolean) => {
    const result = mayor.repair(issue, urgent)
    if (result) setToast(result)
  }

  /** Close the menu (after its launch animation). */
  const leaveMenu = () => setMenu(null)

  /** An option was chosen on the title screen: fly the camera home while the sky opens. */
  const onMenuLaunch = () => {
    if (menu === 'start') flyTo(null)
  }

  /** Photo mode: everything but the city fades away. */
  const togglePhoto = () => {
    if (photo) {
      setPhoto(false)
      setOrbit(false)
      return
    }
    cancelReport(false)
    setNewsOpen(false)
    if (isMayor) clock.setSpeed(0)
    setPhoto(true)
  }

  const resetCamera = () => {
    setHighlight(null)
    flyTo(null)
  }

  /** A choice in a news pop-up. */
  const onNewsAction = (action: NewsAction) => {
    if (action.type === 'mayor' && action.choice === 'policies') {
      news.dismiss()
      setPoliciesOpen(true)
      return
    }
    if (action.type === 'mayor' && action.choice !== 'play' && newsOnScreen) {
      const result = mayor.choose(action.choice, newsOnScreen.id)
      if (result) return result
    }
    news.dismiss()
    if (action.type === 'report') startReport(action.category)
    else if (action.type === 'view') setView(action.view)
    else if (action.type === 'mayor' && action.choice === 'play') setRole('mayor')
    else if (action.type === 'issue') {
      const issue = issues.find((i) => i.id === action.issueId)
      if (issue) pickIssue(issue)
    }
  }

  // Keyboard shortcuts. e.code is the physical key, so they also work with the Bulgarian layout.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey || modalOpen || photo) return
      if (e.key === 'Escape') {
        if (newsOpen) closeNews()
        else if (reportMode) cancelReport()
        else if (selectedId !== null) selectIssue(null)
        else if (building) setBuilding(null)
        else if (highlight) setHighlight(null)
        else setMenu('pause')
        return
      }
      const target = e.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="textbox"]'))) return
      if (e.shiftKey && e.code !== 'Slash') return
      const digit = /^Digit([1-5])$/.exec(e.code)
      if (digit) setView(VIEW_ORDER[Number(digit[1]) - 1])
      else if (e.code === 'KeyN') toggleReport()
      else if (e.code === 'KeyM') toggleRole()
      else if ((e.code === 'KeyE' || ((!e.code || e.code === 'Unidentified') && e.key === 'e')) &&
        isMayor && !weekBlocked && mayor.state && !mayor.state.over) {
        if (mayor.endWeek()) clock.reset()
      } else if ((e.code === 'Space' || e.code === 'KeyP') && isMayor && mayor.state && !mayor.state.over &&
        !(target instanceof HTMLElement && target.closest('button, a, [role="button"]'))) clock.setSpeed(clock.speed ? 0 : 1)
      else if (!reportMode && (e.code === 'KeyF' || (e.code === 'Slash' && !e.shiftKey))) searchRef.current?.focus()
      else if (e.code === 'KeyA' && isMayor && mayor.state) setActionsOpen(true)
      else if (e.code === 'KeyB') toggleNews()
      else if (e.code === 'KeyK' && mapStatus === 'ready') togglePhoto()
      else if (e.code === 'KeyC') resetCamera()
      else if (e.code === 'KeyH' || (e.code === 'Slash' && e.shiftKey)) setHelpOpen(true)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <>
      <div
        className={`app ${menu === 'start' ? 'app-intro' : ''} ${photo ? 'app-photo' : ''}`}
        inert={modalOpen}
        onFocusCapture={(event) => {
          if (event.target instanceof HTMLElement) lastHudFocus.current = event.target
        }}
      >
        <CityMap
          key={mapAttempt}
          issues={issues}
          places={places}
          view={view}
          reportMode={pickingLocation}
          draftLocation={draft}
          highlight={highlight}
          selectedIssueId={selectedId}
          cameraToken={camera.token}
          focus={camera.focus}
          onSelectIssue={selectIssue}
          onPickLocation={pickReportLocation}
          onStatusChange={setMapStatus}
          canvasRef={canvasRef}
          selectedBuilding={building}
          onSelectBuilding={setBuilding}
          spin={menu === 'start' || (photo && orbit)}
          mapHandle={mapHandle}
          overcast={!photo && weather ? weather.code >= 3 : false}
          lookAt={photoLookAt}
        />
        <WeatherFx weather={weather} />

        <header className="top-left">
          <button type="button" className="logo menu-trigger" onClick={() => setMenu('pause')} aria-label={t('menuOpen')} title={t('menu')}>
            <span className="logo-code" aria-hidden>{t('cityCode')}</span>
            <Menu className="logo-menu" size={20} aria-hidden />
          </button>
          <div>
            <h1>{t('appName')}</h1>
            <p>{t('appTagline')}</p>
          </div>
        </header>

        <ViewMenu view={view} onChange={setView} />

        <div className="top-right" hidden={reportMode}>
          <SearchBox issues={issues} places={places} inputRef={searchRef} onPickIssue={pickIssue} onPickPlace={pickPlace} />
        </div>

        <aside className="left-column">
          {isMayor && <MayorPanel mayor={mayor} clock={clock} issues={issues} onPickIssue={pickIssue} onPolicies={() => setPoliciesOpen(true)} onActions={() => setActionsOpen(true)} />}
          {isMayor
            ? <CityVoice mayor={mayor} issues={issues} onPickIssue={pickIssue} />
            : <StatsPanel issues={issues} places={places} view={view} />}
        </aside>
        {isMayor && !reportMode && <MayorStrip mayor={mayor} clock={clock} />}
        {isMayor && !reportMode && <Advisor mayor={mayor} />}

        <aside className="right-column" hidden={pickingLocation}>
          {draft ? (
            <ReportForm
              location={draft}
              issues={issues}
              places={places}
              initialCategory={reportCategory}
              onSupportExisting={supportExisting}
              onSubmit={submitReport}
              onCancel={() => cancelReport()}
              submitError={submitError}
              onClearSubmitError={() => setSubmitError(null)}
            />
          ) : building ? (
            <BuildingPanel
              building={building}
              issues={issues}
              places={places}
              onClose={() => setBuilding(null)}
              onPickIssue={pickIssue}
              onPickPlace={pickPlace}
              onReportHere={() => reportAtBuilding(building.center)}
            />
          ) : (
            <IssuePanel
              issues={issues}
              places={places}
              onCopyLink={() => {
                setToast('linkCopied')
                unlock('loudVoice')
              }}
              selectedId={selectedId}
              mayor={isMayor ? mayor : null}
              onSelect={selectIssue}
              onFocus={focusIssue}
              onVote={(id) => saveIssueChange(() => {
                vote(id)
                countVote()
              })}
              onRepair={repair}
              actionError={actionError}
            />
          )}
        </aside>

        <div className="map-feedback">
          {mapStatus === 'loading' && (
            <div className="map-message" role="status">
              <LoaderCircle className="map-spinner" size={18} aria-hidden /> {t('mapLoading')}
            </div>
          )}
          {mapStatus === 'error' && (
            <div className="map-message map-error">
              <p role="alert"><TriangleAlert size={18} aria-hidden /> {t('mapError')}</p>
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  setMapStatus('loading')
                  setMapAttempt((attempt) => attempt + 1)
                }}
              >
                {t('mapRetry')}
              </button>
            </div>
          )}
          {pickingLocation && mapStatus === 'ready' && (
            <div className="map-message hint-banner" role="status">
              <Crosshair size={16} aria-hidden /> {t('reportHint')}
            </div>
          )}
          {locating && (
            <div className="map-message" role="status">
              <LoaderCircle className="map-spinner" size={16} aria-hidden /> {t('locating')}
            </div>
          )}
          {view === 'buildings' && !building && !reportMode && mapStatus === 'ready' && (
            <div className="map-message building-hint" role="status">
              <Building2 size={16} aria-hidden /> {t('buildingClickHint')}
            </div>
          )}
          {emptyPlacesView && !reportMode && mapStatus === 'ready' && (
            <div className="map-message mobile-places" role="status">
              <MapPin size={16} aria-hidden /> {t('noPlaces')}
            </div>
          )}
          {isMayor && !reportMode && toastNotice}
        </div>
        {pickingLocation && mapStatus === 'ready' && (
          <div className="map-target" aria-hidden><Crosshair size={16} /></div>
        )}
        {(!isMayor || reportMode) && toastNotice}

        {newsOpen && (
          <NewsInbox
            items={news.items}
            issues={issues}
            popupsEnabled={news.popupsEnabled}
            onTogglePopups={news.setPopups}
            onOpen={(id) => {
              closeNews()
              news.open(id)
            }}
            onMarkAllRead={news.markAllRead}
            onClose={closeNews}
          />
        )}

        {photo && (
          <PhotoMode map={mapHandle} time={photoTime} onTime={setPhotoTime} orbit={orbit} onOrbit={setOrbit} onClose={togglePhoto} />
        )}

        <BottomBar
          issues={issues}
          onPhoto={togglePhoto}
          photoDisabled={mapStatus !== 'ready'}
          weather={weather}
          unreadNews={news.unread}
          newsOpen={newsOpen}
          newsButtonRef={newsButtonRef}
          onToggleNews={toggleNews}
          onHelp={() => setHelpOpen(true)}
          onLocate={locateMe}
          locating={locating}
          role={role}
          reportMode={reportMode}
          reportDisabled={mapStatus !== 'ready' && !reportMode}
          reportButtonRef={reportButtonRef}
          onToggleReport={toggleReport}
          onToggleRole={toggleRole}
          onResetCamera={resetCamera}
        />
      </div>

      {popupItem && (
        <NewsPopup key={popupItem.id} item={popupItem} issues={issues} position={news.position} onAction={onNewsAction} onSkipAll={news.dismissAll} />
      )}
      {menu && (
        <MainMenu
          mode={menu}
          role={role}
          mayor={mayor}
          popupsEnabled={news.popupsEnabled}
          onTogglePopups={news.setPopups}
          onResume={() => setMenu(null)}
          onLaunch={onMenuLaunch}
          onExplore={() => {
            setRole('resident')
            leaveMenu()
          }}
          onPlay={() => {
            setRole('mayor')
            leaveMenu()
          }}
          onNewTerm={() => {
            const result = mayor.restartTerm()
            if (result) setToast(result)
            setRole('mayor')
            leaveMenu()
          }}
        />
      )}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      {election && (
        <ElectionNight
          approval={election.history.at(-1) ?? mayor.approval}
          history={election.history}
          term={election.term}
          impeached={Boolean(election.impeached)}
          legacy={t(legacyOf(election.deeds, election.scandal))}
          onClose={closeElection}
        />
      )}
      <AchievementToast />
      {policiesOpen && <PoliciesDialog mayor={mayor} onClose={() => setPoliciesOpen(false)} />}
      {actionsOpen && isMayor && <ActionsDialog mayor={mayor} onClose={() => setActionsOpen(false)} />}
    </>
  )
}

function storageMessage(error: unknown, hasPhoto = false): TKey {
  if (!(error instanceof IssueStorageError)) throw error
  if (error.reason === 'quota') return hasPhoto ? 'photoStorageFull' : 'storageFull'
  return 'storageUnavailable'
}
