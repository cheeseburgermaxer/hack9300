import { ArrowLeft, Download, MapPin } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ACCESS_OPTIONS, isAccessOption, readAccessibilitySuggestions, saveAccessibilitySuggestion, type AccessOption } from '../data/accessibility'
import { venueAccessNotes } from '../data/venueAccessNotes'
import { placeName } from '../geo'
import { useLang } from '../i18n'
import type { Place } from '../types'
import { searchKey } from '../searchText'
import { Panel } from './Panel'

interface Props {
  places: Place[]
  selected: Place | null
  onSelect: (place: Place | null) => void
}

export function PlaceDirectory({ places, selected, onSelect }: Props) {
  const { t, lang, tf } = useLang()
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState(readAccessibilitySuggestions)
  const backButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (selected) backButton.current?.focus({ preventScroll: true })
  }, [selected])
  const listed = useMemo(() => {
    const term = searchKey(query)
    return places
      .filter((place) => !term || [place.name, place.nameEn, t(`place_${place.kind}`)].some((value) => value && searchKey(value).includes(term)))
      .sort((a, b) => accessDetailsRank(b) - accessDetailsRank(a) ||
        (placeName(a, lang) ?? '').localeCompare(placeName(b, lang) ?? '', lang))
  }, [lang, places, query, t])
  const known = places.filter((place) => accessDetailsRank(place) > 0).length
  const nameOf = (place: Place) => placeName(place, lang) ?? t(`place_${place.kind}`)
  const note = selected ? venueAccessNotes[selected.id] : undefined

  return (
    <Panel title={t('accessibilityDirectory')} icon={<MapPin size={16} aria-hidden />} className="civic-directory">
      <div className="civic-panel-body">
        {selected ? (
          <>
            <button ref={backButton} type="button" className="link-btn" onClick={() => onSelect(null)}><ArrowLeft size={14} aria-hidden /> {t('searchPlaces')}</button>
            <h3>{nameOf(selected)}</h3>
            {(!note || isAccessOption(selected.wheelchair)) && (
              <>
                <p>{t(`wc_${isAccessOption(selected.wheelchair) ? selected.wheelchair : 'unknown'}`)}</p>
                <p className="muted small">{t('accessibilitySource')}</p>
              </>
            )}
            {note && (
              <p>{note.description[lang]} <a href={note.source} target="_blank" rel="noreferrer">{t('accessibilityReference')}</a></p>
            )}
            <CorrectionForm key={selected.id} place={selected}
              pending={suggestions.find((item) => item.placeId === selected.id)}
              onSave={(access, note) => setSuggestions(saveAccessibilitySuggestion({ placeId: selected.id, access, note }))} />
          </>
        ) : (
          <>
            <p className="muted small">{tf('accessibilityCoverage', { known, total: places.length })}</p>
            <label className="civic-filter">
              {t('directorySearch')}
              <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <ul className="civic-places">
              {listed.length === 0 && <li className="muted">{t('noPlaces')}</li>}
              {listed.map((place) => (
                <li key={place.id}>
                  <button type="button" className="issue-row civic-place-row" onClick={() => onSelect(place)}>
                    <span>{nameOf(place)}</span>
                    <span className="muted small">{t(isAccessOption(place.wheelchair) ? `wc_${place.wheelchair}` :
                      venueAccessNotes[place.id] ? 'accessibilityFeatures' : 'wc_unknown')}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {suggestions.length > 0 && (
          <button type="button" className="btn btn-small" onClick={() => downloadCorrections(suggestions)}>
            <Download size={14} aria-hidden /> {tf('exportCorrections', { count: suggestions.length })}
          </button>
        )}
      </div>
    </Panel>
  )
}

function accessDetailsRank(place: Place) {
  return isAccessOption(place.wheelchair) ? 2 : venueAccessNotes[place.id] ? 1 : 0
}

function CorrectionForm({ place, pending, onSave }: {
  place: Place
  pending?: ReturnType<typeof readAccessibilitySuggestions>[number]
  onSave: (access: AccessOption, note: string) => void
}) {
  const { t } = useLang()
  const [access, setAccess] = useState<string>(pending?.access ?? '')
  const [note, setNote] = useState(pending?.note ?? '')
  const [failed, setFailed] = useState(false)

  return (
    <form className="civic-form civic-correction" onSubmit={(event) => {
      event.preventDefault()
      if (!isAccessOption(access)) return
      try {
        onSave(access, note)
        setFailed(false)
      } catch {
        setFailed(true)
      }
    }}>
      <label>
        {t('suggestAccessibility')}
        <select value={access} required onChange={(event) => setAccess(event.target.value)}>
          <option value="">{t('chooseAccessibility')}</option>
          {ACCESS_OPTIONS.map((value) => <option key={value} value={value}>{t(`wc_${value}`)}</option>)}
        </select>
      </label>
      <label>
        {t('accessibilityNote')}
        <textarea value={note} maxLength={280} rows={2} onChange={(event) => setNote(event.target.value)} />
      </label>
      <button type="submit" className="btn btn-primary" disabled={!isAccessOption(access) ||
        (access === place.wheelchair && !note.trim()) ||
        (access === pending?.access && note.trim() === pending.note)}>{t('saveCorrection')}</button>
      {failed && <p className="error" role="alert">{t('storageUnavailable')}</p>}
      {pending && <p className="muted small" role="status">{t('correctionSaved')}</p>}
    </form>
  )
}

function downloadCorrections(suggestions: ReturnType<typeof readAccessibilitySuggestions>) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(suggestions, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'dobrich-accessibility-suggestions.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
