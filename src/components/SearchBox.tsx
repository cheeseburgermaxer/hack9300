import { House, Search, X } from 'lucide-react'
import { useId, useMemo, useRef, useState, type Ref } from 'react'
import { PLACE_KINDS } from '../config'
import { DISTRICT_ALIASES, DISTRICT_IDS, districtName, districtOf, type DistrictId } from '../game/districts'
import { placeName } from '../geo'
import { useLang } from '../i18n'
import type { Issue, Place } from '../types'
import { searchKey } from '../searchText'
import { CategoryIcon } from './IssuePanel'

interface Props {
  issues: Issue[]
  places: Place[]
  inputRef?: Ref<HTMLInputElement>
  onPickIssue: (issue: Issue) => void
  onPickPlace: (place: Place) => void
  onPickDistrict: (district: DistrictId) => void
}

type Result =
  | { type: 'issue'; issue: Issue }
  | { type: 'place'; place: Place }
  | { type: 'district'; district: DistrictId; waiting: number }

const resultKey = (r: Result) =>
  r.type === 'issue' ? `issue-${r.issue.id}` : r.type === 'place' ? `place-${r.place.id}` : `district-${r.district}`

// Search terms of every district, worked out once.
const DISTRICT_TERMS = DISTRICT_IDS.map((district) => ({ district, terms: DISTRICT_ALIASES[district].map(searchKey) }))

/** Search box for districts, named places and reports. */
export function SearchBox({ issues, places, inputRef, onPickIssue, onPickPlace, onPickDistrict }: Props) {
  const { t, tf, lang, issueTitle } = useLang()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const listId = useId()
  const normalizedQuery = searchKey(query)
  const hasQuery = normalizedQuery.length >= 2

  const index = useMemo(() => {
    if (!hasQuery) return null
    const kinds = Object.fromEntries(Object.keys(PLACE_KINDS).map((kind) => [kind, searchKey(t(`place_${kind as Place['kind']}`))]))
    return {
      places: places.filter((place) => place.name?.trim() || place.nameEn?.trim()).map((place) => ({
        place, terms: [searchKey(place.name ?? ''), searchKey(place.nameEn ?? ''), kinds[place.kind] ?? ''],
      })),
      issues: issues.map((issue) => ({ issue, terms: [searchKey(issueTitle(issue)), searchKey(issue.note ?? '')] })),
    }
  }, [hasQuery, issues, places, t, issueTitle])

  const results = useMemo<Result[]>(() => {
    if (!index) return []
    const matches = (term: string) => term.includes(normalizedQuery)
    const hits: Result[] = []
    // Districts first: at most two, so places and reports keep their room.
    for (const { district, terms } of DISTRICT_TERMS) {
      if (!terms.some(matches) && !matches(searchKey(t(districtName(district))))) continue
      const waiting = issues.filter((issue) => issue.status === 'new' && districtOf(issue) === district).length
      hits.push({ type: 'district', district, waiting })
      if (hits.length === 2) break
    }
    const placeLimit = hits.length + 6
    for (const { place, terms } of index.places) {
      if (terms.some(matches)) hits.push({ type: 'place', place })
      if (hits.length === placeLimit) break
    }
    const limit = hits.length + 4
    for (const { issue, terms } of index.issues) {
      if (terms.some(matches)) hits.push({ type: 'issue', issue })
      if (hits.length === limit) break
    }
    return hits
  }, [index, normalizedQuery, issues, t])

  const showList = open && results.length > 0
  const showEmpty = open && hasQuery && results.length === 0
  const activeIndex = showList && active !== null && active < results.length ? active : null

  const close = () => {
    setOpen(false)
    setActive(null)
  }

  const pick = (r: Result) => {
    close()
    if (r.type === 'issue') onPickIssue(r.issue)
    else if (r.type === 'place') onPickPlace(r.place)
    else onPickDistrict(r.district)
  }

  return (
    <div ref={box} className="search-box" role="search" aria-label={t('search')}>
      <Search size={16} className="search-icon" aria-hidden />
      <input
        ref={inputRef}
        type="search"
        value={query}
        placeholder={t('searchPlaceholder')}
        aria-label={t('search')}
        role="combobox"
        aria-expanded={showList}
        aria-controls={showList ? listId : undefined}
        aria-activedescendant={activeIndex === null ? undefined : `${listId}-${activeIndex}`}
        aria-autocomplete="list"
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(null)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length) {
            e.preventDefault()
            const down = e.key === 'ArrowDown'
            const next = activeIndex === null
              ? (down ? 0 : results.length - 1)
              : Math.min(Math.max(activeIndex + (down ? 1 : -1), 0), results.length - 1)
            setOpen(true)
            setActive(next)
          } else if (e.key === 'Enter' && activeIndex !== null) {
            e.preventDefault()
            pick(results[activeIndex])
          } else if (e.key === 'Escape' && (showList || showEmpty || query)) {
            e.preventDefault()
            e.stopPropagation()
            if (showList || showEmpty) close()
            else setQuery('')
          }
        }}
      />
      {query && (
        <button
          type="button"
          className="icon-btn search-clear"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setQuery('')
            close()
            box.current?.querySelector('input')?.focus()
          }}
          aria-label={t('clearSearch')}
        >
          <X size={14} aria-hidden />
        </button>
      )}

      {showList && (
        <ul id={listId} className="search-results" role="listbox" aria-label={t('search')}>
          {results.map((r, i) => (
            <li
              key={resultKey(r)}
              id={`${listId}-${i}`}
              ref={i === activeIndex ? (option) => option?.scrollIntoView?.({ block: 'nearest' }) : undefined}
              role="option"
              aria-selected={i === activeIndex}
              className={i === activeIndex ? 'active' : ''}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(r)}
            >
              {r.type === 'issue' ? (
                <>
                  <CategoryIcon category={r.issue.category} size={14} />
                  <span className="search-text">
                    <span className="search-title">{issueTitle(r.issue)}</span>
                    <span className="search-sub">{t('searchIssues')} · {t(`status_${r.issue.status}`)}</span>
                  </span>
                </>
              ) : r.type === 'district' ? (
                <>
                  <span className="cat-icon search-district-icon" aria-hidden="true"><House size={14} /></span>
                  <span className="search-text">
                    <span className="search-title">{t(districtName(r.district))}</span>
                    <span className="search-sub">
                      {t('searchDistrict')} · {r.waiting ? tf('searchDistrictOpen', { n: r.waiting }) : t('searchDistrictCalm')}
                    </span>
                  </span>
                </>
              ) : (
                <>
                  <PlaceIcon place={r.place} />
                  <span className="search-text">
                    <span className="search-title">{placeName(r.place, lang) ?? t('unnamed')}</span>
                    <span className="search-sub">{t(`place_${r.place.kind}`)}</span>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div role="status" className={showEmpty ? 'search-results search-empty' : 'sr-only'}>
        {showEmpty && <p className="muted empty">{t('searchNoResults')}</p>}
      </div>
    </div>
  )
}

function PlaceIcon({ place }: { place: Place }) {
  const { icon: Icon, color } = PLACE_KINDS[place.kind]
  return (
    <span className="cat-icon" style={{ background: `${color}22`, color, borderColor: `${color}66` }} aria-hidden="true">
      <Icon size={14} />
    </span>
  )
}
