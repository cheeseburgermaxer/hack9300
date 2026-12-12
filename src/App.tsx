import { Building2, Crosshair, LoaderCircle, MapPin, Menu, Search, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDevMode } from './dev/devMode'
import { emitCinema } from './cinema/cues'
import { BottomBar } from './components/BottomBar'
import { MainMenu } from './components/MainMenu'
import { AchievementToast } from './components/AchievementToast'
import { legacyOf } from './game/mayor'
import { countBuilding, countView, countVote, unlock } from './game/achievements'
import { useAchievementWatcher } from './game/useAchievementWatcher'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { SelectedBuilding } from './buildings'
import { HelpDialog } from './components/HelpDialog'
import { IssuePanel } from './components/IssuePanel'
import { PlaceDirectory } from './components/PlaceDirectory'
import { ReportForm } from './components/ReportForm'
import { ReportLocation } from './components/ReportLocation'
import { SearchBox } from './components/SearchBox'
import { StatsPanel } from './components/StatsPanel'
import { ViewMenu } from './components/ViewMenu'
import { IssueStorageError, mayorIssueStore, residentIssueStore, useIssues } from './data/issueStore'
import { liveIssueStore, setLiveMode, useLiveMode } from './data/liveStore'
import { LiveBadge } from './components/LiveBadge'
import { readReportLink } from './data/reportLink'
import { useWeatherFx, weatherEffectFor } from './fx/weatherEffects'
import { Advisor } from './game/Advisor'
import { CityVoice } from './game/CityVoice'
import { PoliciesDialog } from './game/PoliciesDialog'
import { setMusicScene, startGameMusic } from './game/musicPlayer'
import { useWeekClock } from './game/useWeekClock'
import { useMayor } from './game/useMayor'
import { TUTORIAL } from './game/progress'
import { districtCentre, type DistrictId } from './game/districts'
import placesData from './data/places.json'
import { isInsideCity, type LatLon } from './geo'
import { useWeather } from './hooks/useWeather'
import { useLang, type TKey } from './i18n'
import type { CameraFocus, CityMap, MapStatus } from './map/CityMap'
import { warmCityPreparation } from './map/city3d/prepareCity'
import { nightForMapTime, type MapTime, type TimeOfDay } from './map/mapTime'
import type { NewsAction } from './news/news'
import { NewsInbox } from './news/NewsInbox'
import { NewsPopup } from './news/NewsPopup'
import { useNews } from './news/useNews'
import type { InfoView, Issue, IssueCategory, Place, Role } from './types'

const PhotoMode = lazy(() => import('./components/PhotoMode').then(({ PhotoMode }) => ({ default: PhotoMode })))
const BuildingPanel = lazy(() => import('./components/BuildingPanel').then(({ BuildingPanel }) => ({ default: BuildingPanel })))
const MayorPanel = lazy(() => import('./game/MayorPanel').then(({ MayorPanel }) => ({ default: MayorPanel })))
const MayorStrip = lazy(() => import('./game/MayorPanel').then(({ MayorStrip }) => ({ default: MayorStrip })))
const ElectionNight = lazy(() => import('./game/ElectionNight').then(({ ElectionNight }) => ({ default: ElectionNight })))
const ActionsDialog = lazy(() => import('./game/ActionsDialog').then(({ ActionsDialog }) => ({ default: ActionsDialog })))
const WeatherFx = lazy(() => import('./fx/WeatherFx').then(({ WeatherFx }) => ({ default: WeatherFx })))
const MapWeather = lazy(() => import('./cinema/GameCinema').then(({ MapWeather }) => ({ default: MapWeather })))
const AssistantDialog = lazy(() => import('./assistant/AssistantDialog').then(({ AssistantDialog }) => ({ default: AssistantDialog })))

const places = placesData as Place[]
const VIEW_ORDER: InfoView[] = ['overview', 'issues', 'places', 'buildings', 'accessibility']
const ISSUE_HASH = '#issue='
const ELECTION_KEY = 'dobrich.election.seen'
/** Camera zoom for a district picked in search: wide enough to see the whole neighbourhood. */
const DISTRICT_ZOOM = 15.5

const DevPanel = lazy(() => import('./dev/DevPanel').then((m) => ({ default: m.DevPanel })))
const GameCinema = lazy(() => import('./cinema/GameCinema').then((m) => ({ default: m.GameCinema })))

let mapModule: Promise<typeof import('./map/CityMap')> | undefined
function loadCityMap() {
  return mapModule ??= import('./map/CityMap').catch((error: unknown) => {
    mapModule = undefined
    throw error
  })
}

export default function App() {
  const { t } = useLang()
  // Live mode (?real): the same map, but the reports are real ones from residents' phones
  const liveMode = useLiveMode()
  const resident = useIssues(liveMode ? liveIssueStore : residentIssueStore)
  const simulation = useIssues(mayorIssueStore)
  const weather = useWeather()
  const [weatherFxEnabled] = useWeatherFx()
  const [role, setRole] = useState<Role>('resident')
  const devMode = useDevMode()
  const isMayor = role === 'mayor'
  const store = isMayor ? mayorIssueStore : liveMode ? liveIssueStore : residentIssueStore
  const { issues, addIssue, vote } = isMayor ? simulation : resident
  const residentNews = useNews(resident.issues, weather)
  const mayorNews = useNews(simulation.issues, null, true)
  const news = isMayor ? mayorNews : residentNews
  const setNewsPopups = (enabled: boolean) => {
    residentNews.setPopups(enabled)
    mayorNews.setPopups(enabled)
  }

  const [view, setView] = useState<InfoView>('overview')
  const [reportMode, setReportMode] = useState(false)
  const [pickOnMap, setPickOnMap] = useState(false)
  const [reportCategory, setReportCategory] = useState<IssueCategory | undefined>()
  const [draft, setDraft] = useState<LatLon | null>(null)
  const [initialReport] = useState(() => {
    const link = readReportLink(window.location.hash)
    return issues.find((issue) => issue.id === link?.id) ?? link?.snapshot ?? null
  })
  const [selectedId, setSelectedId] = useState(initialReport?.id ?? null)
  const [snapshot, setSnapshot] = useState(() => readReportLink(window.location.hash)?.snapshot ?? null)
  const sharedIssue = !isMayor && snapshot && snapshot.id === selectedId && !issues.some((issue) => issue.id === selectedId) ? snapshot : null
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null)
  const [highlight, setHighlight] = useState<LatLon | null>(null)
  const [camera, setCamera] = useState<{ token: number; focus: CameraFocus | null }>(() => ({
    token: selectedId === null ? 0 : 1,
    focus: initialReport,
  }))
  const [toast, setToast] = useState<TKey | null>(() => (
    selectedId === null && window.location.hash.startsWith(ISSUE_HASH) ? 'issueLinkUnavailable' : null
  ))
  const [mapStatus, setMapStatus] = useState<MapStatus>('loading')
  const [mapVisible, setMapVisible] = useState(false)
  const [show3d, setShow3d] = useState(false)
  const [MapView, setMapView] = useState<typeof CityMap | null>(null)
  const [mapAttempt, setMapAttempt] = useState(0)
  const [submitError, setSubmitError] = useState<TKey | null>(null)
  const [actionError, setActionError] = useState<TKey | null>(null)
  /** Phones: the mayor's office opened as a sheet over the map */
  const [officeOpen, setOfficeOpen] = useState(false)
  const [newsOpen, setNewsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [policiesOpen, setPoliciesOpen] = useState(false)
  const [actionsOpen, setActionsOpen] = useState(false)
  /** Dobri, the AI idea assistant */
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [locating, setLocating] = useState(false)
  const [menu, setMenu] = useState<'start' | 'pause' | null>(initialReport ? null : 'start')
  const [warmHud, setWarmHud] = useState(false)
  const showHud = menu !== 'start' || warmHud
  const [building, setBuilding] = useState<SelectedBuilding | null>(null)
  const [mapTime, setMapTime] = useState<MapTime>('live')
  const [photo, setPhoto] = useState(false)
  const [photoTime, setPhotoTime] = useState<TimeOfDay>('dusk')
  const [orbit, setOrbit] = useState(false)
  const mapHandle = useRef<MapLibreMap | null>(null)
  const weekBlocked = reportMode ? 'finishReportFirst' : newsOpen ? 'closeNewsFirst' : null
  const mayor = useMayor(simulation.issues, places, isMayor, mayorNews.push, mayorNews.open, setToast, weekBlocked)
  const reportButtonRef = useRef<HTMLButtonElement>(null)
  const newsButtonRef = useRef<HTMLButtonElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  // Phones: search hides behind a button in the header row, so the map gets that room.
  const [searchOpen, setSearchOpen] = useState(false)
  // Phones: the map's 3D and time settings sit behind one small button.
  const [mapToolsOpen, setMapToolsOpen] = useState(false)
  const openSearch = () => {
    setSearchOpen(true)
    requestAnimationFrame(() => searchRef.current?.focus())
  }
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const locationRequest = useRef<{ forReport: boolean } | null>(null)
  const lastHudFocus = useRef<HTMLElement | null>(null)
  const modalWasOpen = useRef(false)
  const pickingLocation = reportMode && !draft
  const pickingOnMap = pickingLocation && pickOnMap && mapVisible && mapStatus === 'ready'
  const emptyPlacesView = places.length === 0 && (view === 'places' || view === 'accessibility')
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
  const newsOnScreen = news.current && !menu && !reportMode && !helpOpen && !newsOpen && !policiesOpen && !actionsOpen && !assistantOpen &&
    !photo && !election && !(initialReport && selectedId === initialReport.id && !isMayor) ? news.current : null
  // The tense theme starts when approval drops under 30 % (or a scandal builds) and only ends once
  // the city recovers past 36 % (and the scandal cools), so the music does not flip back and forth.
  const pressureRef = useRef(false)
  const scandal = mayor.state?.scandal ?? 0
  if (!pressureRef.current && (mayor.approval < 30 || scandal >= 60)) pressureRef.current = true
  else if (pressureRef.current && mayor.approval >= 36 && scandal < 50) pressureRef.current = false
  const musicTrack = menu === 'start' ? 'main-menu'
    : newsOnScreen?.kind === 'festival' ? 'city-festival'
      // A city in trouble (low approval or a scandal brewing) gets the tense theme.
      : isMayor && !photo ? (pressureRef.current ? 'city-under-pressure' : 'mayor-mode')
        : nightForMapTime(photo ? photoTime : mapTime) >= 0.6 ? 'dusk-night' : 'main-menu'
  useEffect(() => {
    if (!election) setMusicScene(musicTrack)
  }, [election, musicTrack])
  const modalOpen = Boolean(menu || newsOnScreen || helpOpen || policiesOpen || actionsOpen || assistantOpen || election)
  const weatherEffect = mapVisible && mapStatus === 'ready' && !photo && !modalOpen && weatherFxEnabled
    ? weatherEffectFor(weather)
    : null
  const { endWeek } = mayor
  const clock = useWeekClock(
    useCallback(() => endWeek(true), [endWeek]),
    !isMayor || !mayor.state || mayor.state.over || Boolean(weekBlocked) || modalOpen || photo,
  )
  useAchievementWatcher({ mayor, isMayor, inCity: menu === null, weather })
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

  const flyTo = useCallback((focus: CameraFocus | null) => setCamera((c) => ({ token: c.token + 1, focus })), [])

  useEffect(() => {
    if (!mapVisible || MapView) return
    let active = true
    void loadCityMap().then(
      (module) => { if (active) setMapView(() => module.CityMap) },
      () => { if (active) setMapStatus('error') },
    )
    return () => { active = false }
  }, [mapVisible, MapView, mapAttempt])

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
    if (pickingOnMap && !modalOpen) canvasRef.current?.focus()
  }, [pickingOnMap, modalOpen])

  const selectIssue = useCallback((id: string | null) => {
    setSelectedId(id)
    setSnapshot(null)
    if (id !== null) {
      setBuilding(null)
      setSelectedPlace(null)
    }
    setActionError(null)
    setHighlight(null)
    const url = new URL(window.location.href)
    if (id !== null) url.hash = isMayor ? '' : `${ISSUE_HASH}${encodeURIComponent(id)}`
    else if (url.hash.startsWith(ISSUE_HASH)) url.hash = ''
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url)
  }, [isMayor])

  useEffect(() => {
    if (selectedId === null || sharedIssue) return
    const onStorage = () => {
      if (store.getAll().some((issue) => issue.id === selectedId)) return
      selectIssue(null)
      setToast('issueLinkUnavailable')
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [selectIssue, selectedId, sharedIssue, store])

  const cancelLocationPick = useCallback(() => {
    if (!locationRequest.current?.forReport) return
    locationRequest.current = null
    setLocating(false)
  }, [])

  const cancelReport = useCallback((restoreFocus = true) => {
    cancelLocationPick()
    setReportMode(false)
    setPickOnMap(false)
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
      if (isMayor) return
      const link = readReportLink(hash)
      const issue = issues.find((item) => item.id === link?.id) ?? link?.snapshot
      setSnapshot(link?.snapshot ?? null)
      setSelectedId(issue?.id ?? null)
      setActionError(null)
      if (issue) {
        cancelReport(false)
        setSelectedPlace(null)
        setBuilding(null)
        setMenu(null)
        setToast(null)
        focusIssue(issue)
      } else if (hash.startsWith(ISSUE_HASH)) {
        setToast('issueLinkUnavailable')
      }
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [cancelReport, focusIssue, isMayor, issues])

  useEffect(() => () => { locationRequest.current = null }, [])

  const pickReportLocation = (location: LatLon) => {
    cancelLocationPick()
    setPickOnMap(false)
    setDraft(location)
  }

  const startReport = (category?: IssueCategory) => {
    if (isMayor) return
    setToast(null)
    setNewsOpen(false)
    setReportCategory(category)
    setReportMode(true)
    selectIssue(null)
    setBuilding(null)
    setSelectedPlace(null)
  }

  /** From a building's details: report a problem at that building. */
  const reportAtBuilding = (at: LatLon) => {
    startReport()
    setDraft(at)
  }

  const toggleReport = () => {
    if (reportMode) cancelReport()
    else startReport()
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
    setSelectedPlace(place)
    setHighlight(place)
    flyTo(place)
  }

  /** A district from search: show its reports from a little higher up, so the whole neighbourhood fits. */
  const pickDistrict = (district: DistrictId) => {
    setView((current) => current === 'places' || current === 'accessibility' ? 'issues' : current)
    selectIssue(null)
    setBuilding(null)
    setSelectedPlace(null)
    setHighlight(null)
    flyTo({ ...districtCentre(district), zoom: DISTRICT_ZOOM })
  }

  const pickIssue = (issue: Issue) => {
    setOfficeOpen(false)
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

  const switchRole = (next: Role) => {
    if (next === role) return
    startGameMusic()
    cancelReport(false)
    selectIssue(null)
    setNewsOpen(false)
    setSelectedPlace(null)
    setBuilding(null)
    setView(next === 'mayor' ? 'issues' : 'overview')
    setRole(next)
  }
  const toggleRole = () => switchRole(isMayor ? 'resident' : 'mayor')

  const openMap = (detailed: boolean) => {
    if (!mapVisible) {
      if (detailed) warmCityPreparation()
      setMapStatus('loading')
      setShow3d(detailed)
      setMapVisible(true)
    }
  }
  const toggleMap = () => {
    if (mapVisible) {
      setMapVisible(false)
      setPickOnMap(false)
      setBuilding(null)
    } else openMap(true)
  }
  const pickWithMap = () => {
    setPickOnMap(true)
    if (mapVisible && mapStatus === 'error') {
      setMapStatus('loading')
      setMapAttempt((attempt) => attempt + 1)
    } else openMap(false)
  }
  const showIssueOnMap = (issue: Issue) => {
    openMap(true)
    focusIssue(issue)
    if (issue === sharedIssue) setHighlight(issue)
  }

  const repair = (issue: Issue, urgent: boolean) => {
    const result = mayor.repair(issue, urgent)
    if (result) setToast(result)
  }

  const leaveMenu = () => setMenu(null)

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
    else if (action.type === 'mayor' && action.choice === 'play') switchRole('mayor')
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
      else if (e.code === 'KeyN' && !isMayor) toggleReport()
      else if (e.code === 'KeyM') toggleRole()
      else if ((e.code === 'KeyT' || ((!e.code || e.code === 'Unidentified') && e.key === 't')) &&
        isMayor && !weekBlocked && mayor.state && !mayor.state.over) {
        if (mayor.endWeek()) clock.reset()
      } else if ((e.code === 'Space' || e.code === 'KeyP') && isMayor && mayor.state && !mayor.state.over &&
        !(target instanceof HTMLElement && target.closest('button, a, [role="button"]'))) clock.setSpeed(clock.speed ? 0 : 1)
      else if (!reportMode && (e.code === 'KeyF' || (e.code === 'Slash' && !e.shiftKey))) openSearch()
      else if (e.code === 'KeyR' && isMayor && mayor.state && !mayor.state.over) setActionsOpen(true)
      else if (e.code === 'KeyB') toggleNews()
      else if (e.code === 'KeyK' && mapVisible && mapStatus === 'ready') togglePhoto()
      else if (e.code === 'KeyC') resetCamera()
      else if (e.code === 'KeyH' || (e.code === 'Slash' && e.shiftKey)) setHelpOpen(true)
      else if (e.code === 'KeyI') setAssistantOpen(true)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const firstMayorIssue = useMemo(() => {
    if (!isMayor) return null
    let first: Issue | null = null
    for (const issue of issues) {
      if (issue.status === 'new' && (!first || issue.votes > first.votes)) first = issue
    }
    return first
  }, [isMayor, issues])
  // While the tutorial leads up to picking a report, the list and the map both point at this one.
  const tutorialHint = mayor.state && !mayor.state.over && mayor.state.tutorial !== null ? TUTORIAL[mayor.state.tutorial]?.hint : undefined
  const suggestedId = isMayor && (tutorialHint === 'goal' || tutorialHint === 'select') ? firstMayorIssue?.id ?? null : null

  return (
    <>
      <div
        className={`app ${menu === 'start' ? 'app-intro' : ''} ${photo ? 'app-photo' : ''} ${isMayor && officeOpen && !reportMode ? 'office-open' : ''} ${searchOpen ? 'search-open' : ''}`}
        inert={modalOpen}
        onFocusCapture={(event) => {
          if (event.target instanceof HTMLElement) lastHudFocus.current = event.target
        }}
      >
        {mapVisible && MapView && <MapView
          key={mapAttempt}
          issues={issues}
          places={places}
          view={view}
          draftLocation={draft}
          highlight={highlight}
          selectedIssueId={selectedId}
          suggestedIssueId={suggestedId}
          cameraToken={camera.token}
          focus={camera.focus}
          onSelectIssue={selectIssue}
          onPickLocation={pickReportLocation}
          onStatusChange={setMapStatus}
          canvasRef={canvasRef}
          selectedBuilding={building}
          onSelectBuilding={setBuilding}
          onSelectPlace={pickPlace}
          detailed={show3d}
          reportMode={pickingOnMap}
          time={photo ? photoTime : mapTime}
          orbit={photo && orbit}
          mapHandle={mapHandle}
          paused={menu !== null}
          works={mayor.state?.works}
          week={mayor.state?.week}
        />}
        {weatherEffect === 'fog' && (
          <Suspense fallback={null}><WeatherFx kind={weatherEffect} /></Suspense>
        )}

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

        <ViewMenu view={view} onChange={(next) => {
          if (next !== view) {
            setSelectedPlace(null)
            setBuilding(null)
            selectIssue(null)
          }
          setView(next)
        }} />

        <div
          className="top-right"
          hidden={reportMode}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSearchOpen(false) }}
        >
          {showHud && <>
            <button type="button" className="icon-btn search-toggle" onClick={openSearch} aria-label={t('searchOpen')} title={t('searchOpen')}>
              <Search size={19} aria-hidden />
            </button>
            <SearchBox
              issues={issues}
              places={places}
              inputRef={searchRef}
              onPickIssue={(issue) => { setSearchOpen(false); pickIssue(issue) }}
              onPickPlace={(place) => { setSearchOpen(false); pickPlace(place) }}
              onPickDistrict={(district) => { setSearchOpen(false); pickDistrict(district) }}
            />
          </>}
        </div>

        <aside className="left-column">
          {isMayor && <Suspense fallback={null}><MayorPanel mayor={mayor} clock={clock} issues={issues} onPickIssue={pickIssue} onPolicies={() => setPoliciesOpen(true)} onActions={() => setActionsOpen(true)} onClose={officeOpen ? () => setOfficeOpen(false) : undefined} /></Suspense>}
          {showHud && (isMayor
            ? <CityVoice mayor={mayor} issues={issues} onPickIssue={pickIssue} />
            : <StatsPanel issues={issues} places={places} view={view} />)}
        </aside>
        {isMayor && !reportMode && <Suspense fallback={null}><MayorStrip mayor={mayor} clock={clock} officeOpen={officeOpen} onOffice={() => setOfficeOpen((open) => !open)} /></Suspense>}
        {isMayor && !reportMode && (
          <Advisor
            mayor={mayor}
            issues={issues}
            onFirstReport={firstMayorIssue ? () => pickIssue(firstMayorIssue) : undefined}
            onPolicies={() => setPoliciesOpen(true)}
            onActions={() => setActionsOpen(true)}
            onPickIssue={pickIssue}
          />
        )}

        <aside className="right-column" hidden={pickingOnMap}>
          {showHud && (pickingLocation ? (
            <ReportLocation places={places} locating={locating} pickingOnMap={pickOnMap && mapStatus !== 'error'}
              onLocate={locateMe} onPickOnMap={pickWithMap} onPickPlace={pickReportLocation} onCancel={() => cancelReport()} />
          ) : draft ? (
            <ReportForm
              location={draft}
              issues={issues}
              places={places}
              hasVoted={store.hasVoted}
              initialCategory={reportCategory}
              onSupportExisting={supportExisting}
              onSubmit={submitReport}
              onCancel={() => cancelReport()}
              submitError={submitError}
              onClearSubmitError={() => setSubmitError(null)}
            />
          ) : building ? (
            <Suspense fallback={null}><BuildingPanel
              building={building}
              issues={issues}
              places={places}
              onClose={() => setBuilding(null)}
              onPickIssue={pickIssue}
              onPickPlace={pickPlace}
              onReportHere={isMayor ? undefined : () => reportAtBuilding(building.center)}
            /></Suspense>
          ) : !isMayor && (view === 'places' || view === 'accessibility') ? (
            <PlaceDirectory places={places} selected={selectedPlace} onSelect={(place) => {
              if (place) pickPlace(place)
              else {
                setSelectedPlace(null)
                setHighlight(null)
              }
            }} />
          ) : (
            <IssuePanel
              issues={issues}
              places={places}
              onCopyLink={() => {
                setToast('linkCopied')
                unlock('loudVoice')
              }}
              selectedId={selectedId}
              sharedIssue={sharedIssue}
              hasVoted={store.hasVoted}
              mayor={isMayor ? mayor : null}
              suggestedId={suggestedId}
              onSelect={selectIssue}
              onFocus={selectedId ? showIssueOnMap : focusIssue}
              onVote={(id) => saveIssueChange(() => {
                if (store.hasVoted(id)) return
                vote(id)
                countVote()
              })}
              onRepair={repair}
              actionError={actionError}
              live={liveMode && !isMayor}
            />
          ))}
        </aside>
        {liveMode && !isMayor && <LiveBadge onExit={() => setLiveMode(false)} />}

        <div className="map-feedback">
          {!mapVisible && <button type="button" className="btn map-launch" onClick={() => openMap(true)}>
            <MapPin size={16} aria-hidden /> {t('openMap')}
          </button>}
          {mapVisible && mapStatus === 'loading' && (
            <div className="map-message" role="status">
              <LoaderCircle className="map-spinner" size={18} aria-hidden /> {t('mapLoading')}
            </div>
          )}
          {mapVisible && mapStatus === 'error' && (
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
          {pickingOnMap && (
            <div className="map-message hint-banner" role="status">
              <Crosshair size={16} aria-hidden /> {t('reportHint')}
            </div>
          )}
          {locating && (
            <div className="map-message" role="status">
              <LoaderCircle className="map-spinner" size={16} aria-hidden /> {t('locating')}
            </div>
          )}
          {mapVisible && mapStatus === 'ready' && !pickingOnMap && (
            <div className={`map-view-tools ${mapToolsOpen ? 'is-open' : ''}`}>
              <button
                type="button"
                className="icon-btn map-tools-toggle"
                aria-expanded={mapToolsOpen}
                aria-label={t('mapSettings')}
                title={t('mapSettings')}
                onClick={() => setMapToolsOpen((open) => !open)}
              >
                <SlidersHorizontal size={18} aria-hidden />
              </button>
              <button type="button" className="btn btn-small buildings-toggle" aria-pressed={show3d} onClick={() => setShow3d((on) => !on)} title={t(show3d ? 'mapDetailOff' : 'mapDetailOn')}>
                <Building2 size={15} aria-hidden /> {t('mapDetailOn')}
                <span className="toggle-pip" aria-hidden />
              </button>
              <select className="map-time" aria-label={t('mapTime')} value={mapTime} onChange={(event) => setMapTime(event.target.value as MapTime)}>
                <option value="live">{t('mapTimeLive')}</option>
                <option value="dawn">{t('photoDawn')}</option>
                <option value="day">{t('photoDay')}</option>
                <option value="dusk">{t('photoDusk')}</option>
                <option value="night">{t('photoNight')}</option>
              </select>
            </div>
          )}
          {emptyPlacesView && !reportMode && mapStatus === 'ready' && (
            <div className="map-message mobile-places" role="status">
              <MapPin size={16} aria-hidden /> {t('noPlaces')}
            </div>
          )}
          {isMayor && !reportMode && toastNotice}
        </div>
        {pickingOnMap && (
          <div className="map-target" aria-hidden><Crosshair size={16} /></div>
        )}
        {(!isMayor || reportMode) && toastNotice}

        {newsOpen && (
          <NewsInbox
            items={news.items}
            issues={issues}
            popupsEnabled={news.popupsEnabled}
            onTogglePopups={setNewsPopups}
            onOpen={(id) => {
              closeNews()
              news.open(id)
            }}
            onMarkAllRead={news.markAllRead}
            onClose={closeNews}
          />
        )}

        {photo && (
          <Suspense fallback={null}><PhotoMode map={mapHandle} time={photoTime} onTime={setPhotoTime} orbit={orbit} onOrbit={setOrbit} onClose={togglePhoto} /></Suspense>
        )}

        {showHud && <BottomBar
          issues={issues}
          onPhoto={togglePhoto}
          photoDisabled={!mapVisible || mapStatus !== 'ready'}
          weather={weather}
          unreadNews={news.unread}
          newsOpen={newsOpen}
          newsButtonRef={newsButtonRef}
          onToggleNews={toggleNews}
          onHelp={() => setHelpOpen(true)}
          onAssistant={() => setAssistantOpen(true)}
          onLocate={locateMe}
          locating={locating}
          role={role}
          reportMode={reportMode}
          mapVisible={mapVisible}
          reportButtonRef={reportButtonRef}
          onToggleReport={toggleReport}
          onToggleRole={toggleRole}
          onToggleMap={toggleMap}
        />}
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
          onTogglePopups={setNewsPopups}
          onPrepareMap={() => {
            setWarmHud(true)
            if (!mapVisible) warmCityPreparation()
            void loadCityMap().catch(() => undefined)
          }}
          onResume={() => setMenu(null)}
          onExplore={() => {
            switchRole('resident')
            openMap(true)
            leaveMenu()
          }}
          onPlay={() => {
            switchRole('mayor')
            openMap(true)
            leaveMenu()
          }}
          onNewTerm={() => {
            startGameMusic()
            const result = mayor.restartTerm()
            if (result) setToast(result)
            switchRole('mayor')
            openMap(true)
            leaveMenu()
          }}
          onStartDemo={() => {
            startGameMusic()
            mayorNews.clear()
            const result = mayor.startDemo()
            if (result) setToast(result)
            // The demo looks the same at any hour: the city at dusk.
            setMapTime('dusk')
            switchRole('mayor')
            openMap(true)
            leaveMenu()
          }}
        />
      )}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      {assistantOpen && (
        <Suspense fallback={null}><AssistantDialog
          issues={issues}
          places={places}
          weather={weather}
          role={role}
          onClose={() => setAssistantOpen(false)}
          onPickIssue={pickIssue}
          onPickDistrict={(district) => {
            openMap(true)
            pickDistrict(district)
          }}
          onReport={(category) => {
            cancelReport(false)
            startReport(category)
          }}
          onView={(next) => {
            setSelectedPlace(null)
            setBuilding(null)
            selectIssue(null)
            setView(next)
          }}
        /></Suspense>
      )}
      {election && (
        <Suspense fallback={null}><ElectionNight
          approval={election.history.at(-1) ?? mayor.approval}
          history={election.history}
          term={election.term}
          impeached={Boolean(election.impeached)}
          legacy={t(legacyOf(election.deeds, election.scandal))}
          fixed={election.fixedThisTerm}
          goals={election.goalsMet ?? 0}
          onMusicCue={setMusicScene}
          onClose={closeElection}
        /></Suspense>
      )}
      <AchievementToast hold={modalOpen} />
      {mapVisible && mapStatus === 'ready' && <Suspense fallback={null}><GameCinema map={mapHandle} enabled={!photo && menu === null} /></Suspense>}
      {/* Snow, rain and storms are 3D on the map, in the city itself (fog stays a soft veil on screen) */}
      {mapVisible && mapStatus === 'ready' && weatherFxEnabled && <Suspense fallback={null}><MapWeather map={mapHandle} kind={weatherEffectFor(weather)} /></Suspense>}
      {devMode && <Suspense fallback={null}><DevPanel title={isMayor ? 'Mayor' : 'Resident'} info={mayor.state ? `term ${mayor.state.term} · week ${mayor.state.week} · approval ${mayor.approval}% · scandal ${mayor.state.scandal}` : undefined} actions={[
        { label: '+5000 €', run: () => mayor.devCheat((s) => ({ ...s, budget: s.budget + 5000 })) },
        { label: 'mood +20', run: () => mayor.devCheat((s) => ({ ...s, mood: s.mood + 20 })) },
        { label: 'mood −20', run: () => mayor.devCheat((s) => ({ ...s, mood: s.mood - 20 })) },
        { label: 'scandal +30', run: () => mayor.devCheat((s) => ({ ...s, scandal: Math.min(99, s.scandal + 30) })) },
        { label: 'level 5', run: () => mayor.devCheat((s) => ({ ...s, level: 5, repairsDone: Math.max(s.repairsDone, 60) })) },
        { label: 'agenda 3', run: () => mayor.devCheat((s) => ({ ...s, agenda: 3, used: {} })) },
        { label: 'week 12', run: () => mayor.devCheat((s) => ({ ...s, week: 12 })) },
        { label: 'end week', run: () => mayor.endWeek() },
        { label: 'event: protest', run: () => mayor.devEvent('protest') },
        { label: 'event: festival', run: () => mayor.devEvent('festival') },
        { label: 'event: envelope', run: () => mayor.devEvent('envelope') },
        { label: 'event: storm', run: () => mayor.devEvent('stormDamage') },
        { label: 'be mayor', run: () => switchRole('mayor') },
        { label: 'film: protest', run: () => emitCinema({ kind: 'event', event: 'protest', district: 'druzhba' }) },
        { label: 'film: storm', run: () => emitCinema({ kind: 'event', event: 'stormDamage' }) },
        { label: 'film: frost', run: () => emitCinema({ kind: 'event', event: 'frost' }) },
        { label: 'film: festival', run: () => emitCinema({ kind: 'event', event: 'festival' }) },
        { label: 'film: press', run: () => emitCinema({ kind: 'action', action: 'press' }) },
        { label: 'film: fire deputy', run: () => emitCinema({ kind: 'action', action: 'fireDeputy' }) },
        { label: 'film: repair', run: () => emitCinema({ kind: 'repair', category: 'road', lat: 43.5683, lon: 27.8341, district: 'center' }) },
        { label: 'film: scandal', run: () => emitCinema({ kind: 'scandal', fallout: 'envelope' }) },
        { label: 'film: level up', run: () => emitCinema({ kind: 'levelUp', level: 3 }) },
        { label: 'film: ribbon', run: () => emitCinema({ kind: 'action', action: 'ribbon' }) },
        { label: 'film: volunteers', run: () => emitCinema({ kind: 'action', action: 'volunteers' }) },
        { label: 'film: talk to protest', run: () => emitCinema({ kind: 'choice', event: 'protest', option: 'a', district: 'druzhba' }) },
        { label: 'film: park sold', run: () => emitCinema({ kind: 'choice', event: 'parkSale', option: 'a' }) },
        { label: 'film: statue', run: () => emitCinema({ kind: 'choice', event: 'statue', option: 'a' }) },
        { label: 'film: storm crews', run: () => emitCinema({ kind: 'choice', event: 'stormDamage', option: 'a' }) },
        { label: 'film: LED lights', run: () => emitCinema({ kind: 'policy', policy: 'lights', on: true }) },
        { label: 'film: smart city', run: () => emitCinema({ kind: 'policy', policy: 'smart', on: true }) },
        { label: 'film: budget vote', run: () => emitCinema({ kind: 'policy', policy: 'people', on: true }) },
        { label: 'film: open hall', run: () => emitCinema({ kind: 'policy', policy: 'voice', on: true }) },
        { label: 'film: week', run: () => emitCinema({ kind: 'week', week: 4, approval: 62, budget: 48000 }) },
        { label: 'film: new term', run: () => emitCinema({ kind: 'term', term: 2 }) },
        { label: 'film: goal', run: () => emitCinema({ kind: 'goal' }) },
      ]} /></Suspense>}
      {policiesOpen && <PoliciesDialog mayor={mayor} onClose={() => setPoliciesOpen(false)} />}
      {actionsOpen && isMayor && <Suspense fallback={null}><ActionsDialog mayor={mayor} onClose={() => setActionsOpen(false)} /></Suspense>}
    </>
  )
}

function storageMessage(error: unknown, hasPhoto = false): TKey {
  if (!(error instanceof IssueStorageError)) throw error
  if (error.reason === 'quota') return hasPhoto ? 'photoStorageFull' : 'storageFull'
  return 'storageUnavailable'
}
