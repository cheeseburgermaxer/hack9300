import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useLang } from '../i18n'
import type { CityReport as Report, ReportItem } from '../multiplayer/protocol'
import './report.css'

// The council report: the city's measured numbers and Gemini's plain-language explanation of what
// is happening, on one printable page for the mayor and the council.

const W = {
  bg: {
    ask: 'Доклад за кмета и общинския съвет', make: 'Направи доклад', making: 'Gemini пише доклада…', reopen: 'Отвори доклада', retry: 'Опитай пак',
    hint: 'Gemini преглежда сигналите, гласовете, анкетите и решенията и обяснява какво се случва в града. Анонимно: без имена на играчи.',
    title: 'Доклад за град Добрич', for: 'За кмета и общинския съвет', term: (t: number, w: number, n: number) => `Мандат ${t} · седмица ${w} от ${n}`,
    gemini: (m: string) => `Анализ: Gemini (${m})`, builtin: 'Анализ: вграден (без AI)', cached: 'от кеша',
    notice: { noKey: 'Няма ключ за Gemini: показан е вграденият анализ.', rateLimited: 'Твърде много заявки към Gemini: показан е вграденият анализ.', failed: 'Gemini не отговори: показан е вграденият анализ.' },
    approval: 'Одобрение', open: 'Отворени сигнали', working: 'Ремонти в ход', fixed: 'Решени', budget: 'Бюджет', survey: 'Оценка в анкетите', voters: 'гласували за приоритет',
    trendTitle: 'Одобрение по седмици', situation: 'Какво се случва', problems: 'Най-належащите проблеми', districts: 'Квартали', mood: 'доволство', waiting: 'чакат', repairing: 'в ремонт',
    residents: 'Какво искат жителите', trend: 'Как се променя', risks: 'Рискове', actions: 'Препоръки', when: { now: 'Сега', soon: 'Скоро', later: 'По-късно' },
    categories: 'По вид проблем', category: 'Вид', votes: 'гласа', caveats: 'Ограничения на данните', top: 'Най-подкрепени сигнали',
    openData: 'Отворени данни', geojson: 'Карта на сигналите (GeoJSON)', csv: 'Таблица (CSV)', print: 'Печат / PDF', close: 'Затвори',
    anonymous: 'Анонимен доклад: само общи числа и модерирани коментари, без имена на жители.', refs: 'Основание',
  },
  en: {
    ask: 'Report for the mayor and the city council', make: 'Make the report', making: 'Gemini is writing the report…', reopen: 'Open the report', retry: 'Try again',
    hint: "Gemini reviews the reports, votes, surveys and decisions and explains what is happening in the city. Anonymous: no players' names.",
    title: 'Report on the town of Dobrich', for: 'For the mayor and the city council', term: (t: number, w: number, n: number) => `Term ${t} · week ${w} of ${n}`,
    gemini: (m: string) => `Analysis: Gemini (${m})`, builtin: 'Analysis: built-in (no AI)', cached: 'cached',
    notice: { noKey: 'No Gemini key: the built-in analysis is shown.', rateLimited: 'Too many Gemini requests: the built-in analysis is shown.', failed: 'Gemini did not answer: the built-in analysis is shown.' },
    approval: 'Approval', open: 'Open reports', working: 'Repairs underway', fixed: 'Resolved', budget: 'Budget', survey: 'Survey rating', voters: 'voted for a priority',
    trendTitle: 'Approval by week', situation: 'What is happening', problems: 'The most pressing problems', districts: 'Districts', mood: 'satisfaction', waiting: 'waiting', repairing: 'in repair',
    residents: 'What residents want', trend: 'How it is changing', risks: 'Risks', actions: 'Recommendations', when: { now: 'Now', soon: 'Soon', later: 'Later' },
    categories: 'By kind of problem', category: 'Kind', votes: 'votes', caveats: 'What the data cannot tell', top: 'Most supported reports',
    openData: 'Open data', geojson: 'Map of reports (GeoJSON)', csv: 'Table (CSV)', print: 'Print / PDF', close: 'Close',
    anonymous: "Anonymous report: only totals and moderated comments, no residents' names.", refs: 'Based on',
  },
}

/** The card with the button: the mayor's office and the staff dashboard. */
export function ReportCard({ request }: { request: () => Promise<Report> }) {
  const { lang } = useLang()
  const w = W[lang]
  const [report, setReport] = useState<Report | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const make = async () => {
    setBusy(true)
    setFailed(false)
    try {
      setReport(await request())
      setOpen(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="mp-card report-card">
      <h3>{w.ask}</h3>
      <p className="mp-dim">{w.hint}</p>
      <div className="report-card-row">
        <button type="button" className="mp-btn mp-primary" disabled={busy} onClick={() => void make()}>{busy ? w.making : failed ? w.retry : w.make}</button>
        {report && !busy && <button type="button" className="mp-btn" onClick={() => setOpen(true)}>{w.reopen}</button>}
      </div>
      {open && report && createPortal(<ReportSheet report={report} onClose={() => setOpen(false)} />, document.body)}
    </section>
  )
}

function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const max = 100
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 300},${70 - (v / max) * 66}`).join(' ')
  return (
    <svg className="report-spark" viewBox="0 0 300 74" role="img" aria-label={values.join(', ')}>
      {[25, 50, 75].map((y) => <line key={y} x1="0" x2="300" y1={70 - (y / max) * 66} y2={70 - (y / max) * 66} className="report-grid" />)}
      <polyline points={pts} className="report-line" />
      {values.map((v, i) => <circle key={i} cx={(i / (values.length - 1)) * 300} cy={70 - (v / max) * 66} r="3" className="report-dot"><title>{`${i + 1}: ${v} %`}</title></circle>)}
    </svg>
  )
}

function Items({ title, items, refsLabel }: { title: string; items: ReportItem[]; refsLabel: string }) {
  if (!items.length) return null
  return (
    <section className="report-block">
      <h3>{title}</h3>
      <ul>
        {items.map((it, i) => (
          <li key={i}>{it.text}{it.refs.length > 0 && <span className="report-refs" title={refsLabel}> [{it.refs.join(', ')}]</span>}</li>
        ))}
      </ul>
    </section>
  )
}

export function ReportSheet({ report, onClose }: { report: Report; onClose: () => void }) {
  const { lang } = useLang()
  const w = W[lang]
  const d = report.data
  const t = report.text
  const money = (n: number) => `${n.toLocaleString(lang === 'bg' ? 'bg-BG' : 'en-GB')} €`
  const date = new Date(report.createdAt).toLocaleString(lang === 'bg' ? 'bg-BG' : 'en-GB', { dateStyle: 'long', timeStyle: 'short' })
  const first = d.approvalByWeek[0] ?? d.approvalNow
  const delta = d.approvalNow - first
  return (
    <div className="report-overlay" role="dialog" aria-modal="true" aria-label={w.title}>
      <div className="report-tools">
        <button type="button" className="mp-btn mp-primary" onClick={() => window.print()}>{w.print}</button>
        <button type="button" className="mp-btn" onClick={onClose}>{w.close}</button>
      </div>
      <article className="report-sheet">
        <header className="report-head">
          <div>
            <small>{w.for}</small>
            <h1>{w.title}</h1>
            <p>{w.term(report.term, report.week, d.weeks)} · {date}</p>
          </div>
          <span className={`report-source ${report.source}`}>{report.source === 'gemini' ? w.gemini(report.model ?? 'Gemini') : w.builtin}{report.cached ? ` · ${w.cached}` : ''}</span>
        </header>
        {report.notice && <p className="report-notice">{w.notice[report.notice]}</p>}

        <p className="report-headline">{t.headline}</p>

        <div className="report-kpis">
          <div><b>{d.approvalNow} %</b><span>{w.approval} <em className={delta >= 0 ? 'up' : 'down'}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}</em></span></div>
          <div><b>{d.open}</b><span>{w.open}</span></div>
          <div><b>{d.working}</b><span>{w.working}</span></div>
          <div><b>{d.fixed}</b><span>{w.fixed}</span></div>
          <div><b>{money(d.budget)}</b><span>{w.budget}</span></div>
          <div><b>{d.survey ? `${d.survey.average}/5` : '—'}</b><span>{w.survey}{d.survey ? ` (${d.survey.responses})` : ''}</span></div>
        </div>

        <section className="report-block">
          <h3>{w.situation}</h3>
          <p>{t.situation}</p>
        </section>

        <div className="report-two">
          <Items title={w.problems} items={t.problems} refsLabel={w.refs} />
          <section className="report-block">
            <h3>{w.districts}</h3>
            <table className="report-table">
              <tbody>
                {d.districts.map((x) => (
                  <tr key={x.id}>
                    <th>{x.name}</th>
                    <td className="report-bar-cell"><span className={`report-bar ${x.mood < 30 ? 'bad' : x.mood < 50 ? 'warn' : 'ok'}`} style={{ width: `${Math.max(3, x.mood)}%` }} /><em>{x.mood} %</em></td>
                    <td>{x.open} {w.waiting}{x.working ? ` · ${x.working} ${w.repairing}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <div className="report-two">
          <section className="report-block">
            <h3>{w.trendTitle}</h3>
            <Spark values={d.approvalByWeek} />
          </section>
          <Items title={w.trend} items={t.trend} refsLabel={w.refs} />
        </div>

        <div className="report-two">
          <Items title={w.residents} items={t.residents} refsLabel={w.refs} />
          <Items title={w.risks} items={t.risks} refsLabel={w.refs} />
        </div>

        {t.actions.length > 0 && (
          <section className="report-block report-actions">
            <h3>{w.actions}</h3>
            <ol>
              {t.actions.map((a, i) => (
                <li key={i}><span className={`report-when ${a.when}`}>{w.when[a.when]}</span> {a.text}{a.refs.length > 0 && <span className="report-refs"> [{a.refs.join(', ')}]</span>}</li>
              ))}
            </ol>
          </section>
        )}

        <div className="report-two">
          {d.categories.length > 0 && (
            <section className="report-block">
              <h3>{w.categories}</h3>
              <table className="report-table">
                <thead><tr><th>{w.category}</th><td>{w.open}</td><td>{w.working}</td><td>{w.fixed}</td><td>{w.votes}</td></tr></thead>
                <tbody>{d.categories.map((c) => <tr key={c.id}><th>{c.name}</th><td>{c.open}</td><td>{c.working}</td><td>{c.fixed}</td><td>{c.votes}</td></tr>)}</tbody>
              </table>
            </section>
          )}
          {d.topReports.length > 0 && (
            <section className="report-block">
              <h3>{w.top}</h3>
              <table className="report-table">
                <tbody>{d.topReports.map((r) => <tr key={r.id}><th>{r.category}</th><td>{r.district}</td><td>{r.votes} {w.votes}</td></tr>)}</tbody>
              </table>
            </section>
          )}
        </div>

        <section className="report-block report-caveats">
          <h3>{w.caveats}</h3>
          <p>{t.caveats}</p>
          <p className="report-anon">{w.anonymous} {d.priorityVoters} {w.voters}.</p>
        </section>

        <footer className="report-foot">
          <b>{w.openData}:</b> <a href="/api/open/reports.geojson" target="_blank" rel="noreferrer">{w.geojson}</a> · <a href="/api/open/reports.csv">{w.csv}</a>
        </footer>
      </article>
    </div>
  )
}
