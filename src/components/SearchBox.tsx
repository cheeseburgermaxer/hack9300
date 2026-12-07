import { Search, X } from 'lucide-react'
import { useId, useMemo, useRef, useState, type Ref } from 'react'
import { PLACE_KINDS } from '../config'
import { placeName } from '../geo'
import { useLang } from '../i18n'
import type { Issue, Place } from '../types'
import { CategoryIcon } from './IssuePanel'

interface Props {
  issues: Issue[]
  places: Place[]
  inputRef?: Ref<HTMLInputElement>
  onPickIssue: (issue: Issue) => void
  onPickPlace: (place: Place) => void
}

type Result = { type: 'issue'; issue: Issue } | { type: 'place'; place: Place }

/** Lower-case and without accents, so "училище" also finds "Училище". */
function normalize(text: string) {
  return text.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

/** Search box for named places and reports. */
export function SearchBox({ issues, places, inputRef, onPickIssue, onPickPlace }: Props) {
  const { t, lang, issueTitle } = useLang()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState<number | null>(null)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const listId = useId()
  const normalizedQuery = normalize(query.trim())
  const hasQuery = normalizedQuery.length >= 2

  const results = useMemo<Result[]>(() => {
    if (!hasQuery) return []
    const matches = (text: string | null) => text && normalize(text).includes(normalizedQuery)
    const issueHits: Result[] = issues
      .filter((i) => matches(issueTitle(i)))
      .slice(0, 4)
      .map((issue) => ({ type: 'issue', issue }))
    const placeHits: Result[] = places
      .filter((p) => {
        const name = p.name?.trim() || p.nameEn?.trim()
        return name && (matches(p.name) || matches(p.nameEn) || matches(t(`place_${p.kind}`)))
      })
      .slice(0, 6)
      .map((place) => ({ type: 'place', place }))
    return [...placeHits, ...issueHits]
  }, [hasQuery, normalizedQuery, issues, places, t, issueTitle])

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
    else onPickPlace(r.place)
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
              key={r.type === 'issue' ? `issue-${r.issue.id}` : `place-${r.place.id}`}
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
