import { ChartColumn } from 'lucide-react'
import { useState } from 'react'
import { CATEGORIES, PLACE_KINDS, STATUS_COLORS, WHEELCHAIR_COLORS } from '../config'
import { useLang } from '../i18n'
import type { InfoView, Issue, IssueCategory, IssueStatus, Place, PlaceKind } from '../types'
import { DistributionBar, Panel, StatRow } from './Panel'

interface Props {
  issues: Issue[]
  places: Place[]
  view: InfoView
}

/** Left info window: numbers and a legend for the current info view. */
export function StatsPanel({ issues, places, view }: Props) {
  const { t } = useLang()

  const byStatus = countBy(issues, (i) => i.status)
  const byCategory = countBy(issues, (i) => i.category)
  const fixed = byStatus.fixed ?? 0
  const [weekAgo] = useState(() => Date.now() - 7 * 86_400_000)
  const thisWeek = issues.filter((i) => new Date(i.createdAt).getTime() > weekAgo).length
  const votes = issues.reduce((s, i) => s + i.votes, 0)
  const statuses: IssueStatus[] = ['new', 'in_progress', 'fixed']
  const placeView = view === 'places' || view === 'accessibility'

  return (
    <Panel title={t('stats')} icon={<ChartColumn size={16} />} className="stats-panel" collapsible rememberAs="stats" startClosed>
      {(view === 'issues' || view === 'buildings') && (
        <div className="lead-legend">
          <h3>{t('legend')}</h3>
          <Legend view={view} />
          {view === 'buildings' && <p className="muted small">{t('buildingClickHint')}</p>}
        </div>
      )}
      {(view === 'overview' || view === 'issues' || view === 'buildings') && (
        <>
          <StatRow label={t('totalIssues')} value={issues.length} />
          <StatRow label={t('openIssues')} value={issues.length - fixed} />
          <StatRow label={t('fixedIssues')} value={fixed} />
          <StatRow label={t('resolvedRate')} value={`${issues.length ? Math.round((fixed / issues.length) * 100) : 0} %`} />
          <StatRow label={t('thisWeek')} value={thisWeek} />
          <StatRow label={t('totalVotes')} value={votes} />

          <h3>{t('byStatus')}</h3>
          <DistributionBar parts={statuses.map((s) => ({ value: byStatus[s] ?? 0, color: STATUS_COLORS[s], label: t(`status_${s}`) }))} />
          {statuses.map((s) => (
            <StatRow key={s} color={STATUS_COLORS[s]} label={t(`status_${s}`)} value={pct(byStatus[s], issues.length)} />
          ))}

          <h3>{t('byCategory')}</h3>
          {(Object.keys(CATEGORIES) as IssueCategory[])
            .filter((c) => byCategory[c])
            .sort((a, b) => (byCategory[b] ?? 0) - (byCategory[a] ?? 0))
            .map((c) => (
              <StatRow key={c} color={CATEGORIES[c].color} label={t(`cat_${c}`)} value={byCategory[c]} />
            ))}
        </>
      )}

      {placeView && (
        <>
          {places.length === 0 ? (
            <p className="muted">{t('noPlaces')}</p>
          ) : view === 'places' ? (
            <PlaceStats places={places} />
          ) : (
            <AccessStats places={places} />
          )}
          <p className="muted small">{t('dataSource')}</p>
        </>
      )}
      {view === 'overview' && (
        <>
          <h3>{t('legend')}</h3>
          <Legend view={view} />
        </>
      )}
    </Panel>
  )
}

function PlaceStats({ places }: { places: Place[] }) {
  const { t } = useLang()
  const byKind = countBy(places, (p) => p.kind)
  return (
    <>
      <StatRow label={t('placesInCity')} value={places.length} />
      <h3>{t('legend')}</h3>
      {(Object.keys(PLACE_KINDS) as PlaceKind[]).map((k) => (
        <StatRow key={k} color={PLACE_KINDS[k].color} label={t(`place_${k}`)} value={byKind[k] ?? 0} />
      ))}
    </>
  )
}

function AccessStats({ places }: { places: Place[] }) {
  const { t } = useLang()
  const by = countBy(places, (p) => (p.wheelchair && Object.hasOwn(WHEELCHAIR_COLORS, p.wheelchair) ? p.wheelchair : 'unknown'))
  const known = places.length - (by.unknown ?? 0)
  const keys = ['yes', 'limited', 'no', 'unknown'] as const
  return (
    <>
      <StatRow label={t('placesInCity')} value={places.length} />
      <StatRow label={t('withAccessData')} value={pct(known, places.length)} />
      <DistributionBar parts={keys.map((k) => ({ value: by[k] ?? 0, color: WHEELCHAIR_COLORS[k], label: t(`wc_${k}`) }))} />
      <h3>{t('legend')}</h3>
      {keys.map((k) => (
        <StatRow key={k} color={WHEELCHAIR_COLORS[k]} label={t(`wc_${k}`)} value={by[k] ?? 0} />
      ))}
    </>
  )
}

function Legend({ view }: { view: Exclude<InfoView, 'places' | 'accessibility'> }) {
  const { t } = useLang()
  if (view === 'buildings') {
    return <Gradient label={t('buildingHeight')} from={t('low')} to={t('high')} css="linear-gradient(90deg,#1556c9,#1e9bdc,#3fd0d4,#ffb547,#ff7a1a,#ff4d1a)" />
  }
  if (view === 'issues') {
    return (
      <>
        <Gradient label={t('issueDensity')} from={t('fewer')} to={t('more')} css="linear-gradient(90deg,#235ca6,#1e9bdc,#ffb547,#ff4d1a)" />
        <p className="muted small">{t('issueColumns')}</p>
      </>
    )
  }
  return (
    <div className="legend-list">
      {(Object.keys(STATUS_COLORS) as IssueStatus[]).map((s) => (
        <span key={s} className="legend-item">
          <i className="ring" style={{ borderColor: STATUS_COLORS[s] }} /> {t(`status_${s}`)}
        </span>
      ))}
    </div>
  )
}

function Gradient({ label, from, to, css }: { label: string; from: string; to: string; css: string }) {
  return (
    <div className="gradient-legend">
      <div className="small">{label}</div>
      <div className="gradient" style={{ background: css }} />
      <div className="gradient-ends small muted">
        <span>{from}</span>
        <span>{to}</span>
      </div>
    </div>
  )
}

function countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const item of items) out[key(item)] = (out[key(item)] ?? 0) + 1
  return out
}

function pct(n: number | undefined, total: number) {
  return `${total ? Math.round(((n ?? 0) / total) * 100) : 0} %`
}
