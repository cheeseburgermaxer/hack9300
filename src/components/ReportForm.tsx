import { Camera, MapPin, Send, ThumbsUp, Trash, TriangleExclamationPoint } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { CATEGORIES } from '../config'
import { nearestNamedPlace, placeName, roundMeters, similarOpenIssues } from '../geo'
import { useLang, type TKey } from '../i18n'
import { NOTE_MAX, type Issue, type IssueCategory, type NewIssue, type Place } from '../types'
import { CategoryIcon } from './IssuePanel'
import { Panel } from './Panel'

interface Props {
  location: { lat: number; lon: number }
  issues: Issue[]
  places: Place[]
  hasVoted: (id: string) => boolean
  /** Category chosen in advance, e.g. "road" from an icy-roads warning */
  initialCategory?: IssueCategory
  /** Support an existing nearby report instead of creating a duplicate */
  onSupportExisting: (id: string) => void
  onSubmit: (issue: NewIssue) => void
  onCancel: () => void
  submitError?: TKey | null
  onClearSubmitError?: () => void
}

const categories = Object.keys(CATEGORIES) as IssueCategory[]

/** An example of what to write, matching the chosen category. */
const NOTE_HINTS: Record<IssueCategory, TKey> = {
  streetlight: 'noteHint_streetlight',
  road: 'noteHint_road',
  trash: 'noteHint_trash',
  greenery: 'noteHint_greenery',
  playground: 'noteHint_playground',
  water: 'noteHint_water',
  traffic: 'noteHint_traffic',
  other: 'noteHint_other',
}

/** Form for a new report, opened after the resident clicks a spot on the map. */
export function ReportForm({ location, issues, places, hasVoted, initialCategory, onSupportExisting, onSubmit, onCancel, submitError, onClearSubmitError }: Props) {
  const { t, tf, lang, issueTitle } = useLang()
  const [category, setCategory] = useState<IssueCategory>(initialCategory ?? 'streetlight')
  const [photo, setPhoto] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [photoError, setPhotoError] = useState(false)
  const [preparingPhoto, setPreparingPhoto] = useState(false)
  const landmark = nearestNamedPlace(location, places)
  const similar = similarOpenIssues(location, category, issues)[0]
  const alreadySupported = similar ? hasVoted(similar.issue.id) : false

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (preparingPhoto) return
    onSubmit({ category, lat: location.lat, lon: location.lon, photo, ...(note.trim() ? { note: note.trim() } : {}) })
  }

  const preparePhoto = async (file: File) => {
    onClearSubmitError?.()
    setPhotoError(false)
    setPreparingPhoto(true)
    try {
      setPhoto(await shrinkImage(file))
    } catch {
      setPhotoError(true)
    } finally {
      setPreparingPhoto(false)
    }
  }

  return (
    <Panel title={t('newReport')} icon={<MapPin size={16} />} className="report-panel" onClose={onCancel} focusHeading>
      <form onSubmit={submit} className="report-form">
        <fieldset>
          <legend>{t('category')}</legend>
          <select
            className="category-select"
            value={category}
            onChange={(event) => setCategory(event.target.value as IssueCategory)}
            aria-label={t('category')}
          >
            {categories.map((c) => <option key={c} value={c}>{t(`cat_${c}`)}</option>)}
          </select>
          <div className="category-grid">
            {categories.map((c) => (
              <button
                type="button"
                key={c}
                className={`category-btn ${category === c ? 'active' : ''}`}
                onClick={() => setCategory(c)}
                aria-pressed={category === c}
              >
                <CategoryIcon category={c} size={18} />
                <span>{t(`cat_${c}`)}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <div className={similar ? 'similar-box' : 'sr-only'}>
          <p role="status">
            {similar && (
              <>
                <TriangleExclamationPoint size={15} aria-hidden /> {tf('similarNearby', { dist: tf('metersAway', { n: roundMeters(similar.meters) }) })}
              </>
            )}
          </p>
          {similar && (
            <>
              <p className="similar-desc">
                {issueTitle(similar.issue)} · {similar.issue.votes} {t(similar.issue.votes === 1 ? 'vote' : 'votes')}
              </p>
              <button
                type="button"
                className={`btn btn-small ${alreadySupported ? 'btn-done' : 'btn-primary'}`}
                disabled={alreadySupported}
                onClick={() => onSupportExisting(similar.issue.id)}
              >
                <ThumbsUp size={14} aria-hidden /> {t(alreadySupported ? 'supported' : 'supportInstead')}
              </button>
            </>
          )}
        </div>

        <label className="note-field">
          <span>{t('noteLabel')}</span>
          <textarea
            value={note}
            maxLength={NOTE_MAX}
            rows={2}
            placeholder={t(NOTE_HINTS[category])}
            onChange={(event) => setNote(event.target.value)}
            aria-describedby="note-count"
          />
          <small id="note-count" className={`note-count ${note.length > NOTE_MAX - 30 ? 'near-limit' : ''}`} aria-live="polite">
            {note.length > NOTE_MAX - 30 ? tf('noteLeft', { n: NOTE_MAX - note.length }) : ''}
          </small>
        </label>

        <div className="photo-field">
          <span>{t('photo')}</span>
          {photo ? (
            <div className="photo-preview">
              <img src={photo} alt="" />
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  setPhoto(null)
                  onClearSubmitError?.()
                }}
              >
                <Trash size={14} /> {t('removePhoto')}
              </button>
            </div>
          ) : (
            <label className="btn btn-small file-btn">
              <Camera size={14} /> {t('addPhoto')}
              <input
                type="file"
                accept="image/*"
                disabled={preparingPhoto}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) void preparePhoto(file)
                }}
              />
            </label>
          )}
          {preparingPhoto && <p className="muted small" role="status">{t('photoLoading')}</p>}
          {photoError && <p className="error" role="alert">{t('photoReadError')}</p>}
        </div>

        <p className="form-location muted small">
          {t('location')}:{' '}
          {landmark
            ? `${t('near')} ${placeName(landmark.place, lang) ?? t('unnamed')} · ${tf('metersAway', { n: roundMeters(landmark.meters) })}`
            : `${location.lat.toFixed(5)}, ${location.lon.toFixed(5)}`}
        </p>

        {submitError && <p className="error" role="alert">{t(submitError)}</p>}
        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={preparingPhoto}>
            <Send size={15} /> {t('send')}
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            {t('cancel')}
          </button>
        </div>
      </form>
    </Panel>
  )
}

/** Resizes a photo to at most 900px and JPEG, so it fits in browser storage. */
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()

    const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Photo canvas is unavailable')
    context.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.72)
  } finally {
    URL.revokeObjectURL(url)
  }
}
