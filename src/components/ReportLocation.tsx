import { LocateFixed, MapPin } from 'lucide-react'
import { useState } from 'react'
import { placeName } from '../geo'
import { useLang } from '../i18n'
import type { Place } from '../types'
import { Panel } from './Panel'

interface Props {
  places: Place[]
  locating: boolean
  pickingOnMap: boolean
  onLocate: () => void
  onPickOnMap: () => void
  onPickPlace: (place: Place) => void
  onCancel: () => void
}

export function ReportLocation({ places, locating, pickingOnMap, onLocate, onPickOnMap, onPickPlace, onCancel }: Props) {
  const { t, lang } = useLang()
  const [placeId, setPlaceId] = useState('')
  const landmarks = places
    .flatMap((place) => {
      const name = placeName(place, lang)
      return name ? [{ place, name }] : []
    })
    .sort((a, b) => a.name.localeCompare(b.name, lang))
  const selected = landmarks.find(({ place }) => place.id === placeId)

  return (
    <Panel title={t('reportWhere')} icon={<MapPin size={16} aria-hidden />} className="report-panel" focusHeading>
      <div className="civic-panel-body">
        <p className="muted small">{t('reportLocationHelp')}</p>
        <form className="civic-form" onSubmit={(event) => {
          event.preventDefault()
          if (selected) onPickPlace(selected.place)
        }}>
          <label>
            {t('chooseLandmark')}
            <select value={placeId} onChange={(event) => setPlaceId(event.target.value)} required>
              <option value="">{t('selectPlace')}</option>
              {landmarks.map(({ place, name }) => (
                <option key={place.id} value={place.id}>{name} · {t(`place_${place.kind}`)}</option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-primary" disabled={!selected}>{t('useLandmark')}</button>
        </form>
        <div className="btn-row">
          <button type="button" className="btn" onClick={onLocate} disabled={locating}>
            <LocateFixed size={15} aria-hidden /> {t(locating ? 'locating' : 'myLocation')}
          </button>
          <button type="button" className="btn" onClick={onPickOnMap} disabled={pickingOnMap}>{t('pickOnMap')}</button>
          <button type="button" className="btn" onClick={onCancel}>{t('cancel')}</button>
        </div>
      </div>
    </Panel>
  )
}
