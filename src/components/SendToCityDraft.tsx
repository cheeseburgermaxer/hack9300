import { useState } from 'react'
import { Check, Copy, Mail } from 'lucide-react'
import { useLang } from '../i18n'
import type { IssueCategory } from '../types'

// A report goes to the real municipality: an e-mail draft with everything filled in (what, where,
// a map link, how many residents support it, the link back to the report), or the same text to
// copy into the municipality's own form. The address is set with VITE_CITY_EMAIL; without it the
// resident chooses where to send it.

const CITY_EMAIL = (import.meta.env.VITE_CITY_EMAIL as string | undefined) ?? ''
const CITY_SITE = 'https://www.dobrich.bg'

export interface SendableReport {
  id: string
  category: IssueCategory
  lat: number
  lon: number
  votes: number
  note?: string | null
  createdAt: string
  /** The nearest named place or the district, for people who do not read coordinates */
  place?: string | null
}

export function SendToCity({ report, className = 'btn', compact = false }: { report: SendableReport; className?: string; compact?: boolean }) {
  const { t, lang } = useLang()
  const [copied, setCopied] = useState(false)
  const bg = lang === 'bg'
  const category = t(`cat_${report.category}`)
  const where = report.place ? `${report.place} (${report.lat.toFixed(5)}, ${report.lon.toFixed(5)})` : `${report.lat.toFixed(5)}, ${report.lon.toFixed(5)}`
  const map = `https://www.openstreetmap.org/?mlat=${report.lat.toFixed(5)}&mlon=${report.lon.toFixed(5)}#map=19/${report.lat.toFixed(5)}/${report.lon.toFixed(5)}`
  const link = `${location.origin}/#issue=${encodeURIComponent(report.id)}`
  const date = new Date(report.createdAt).toLocaleDateString(bg ? 'bg-BG' : 'en-GB')
  const subject = bg ? `Сигнал: ${category}${report.place ? ` – ${report.place}` : ''}` : `Report: ${category}${report.place ? ` – ${report.place}` : ''}`
  const text = (bg
    ? [
        'Здравейте,', '',
        `Сигнализирам за проблем в град Добрич: ${category.toLowerCase()}.`, '',
        `Място: ${where}`,
        `Карта: ${map}`,
        report.note ? `Описание: ${report.note}` : '',
        `Подаден на: ${date}`,
        `Подкрепен от ${report.votes} ${report.votes === 1 ? 'жител' : 'жители'} в „Твоят Добрич“.`,
        `Сигналът със снимка и актуален статус: ${link}`, '',
        'Моля, информирайте ме за предприетите действия.', '',
        'Поздрави',
      ]
    : [
        'Hello,', '',
        `I am reporting a problem in the town of Dobrich: ${category.toLowerCase()}.`, '',
        `Place: ${where}`,
        `Map: ${map}`,
        report.note ? `Description: ${report.note}` : '',
        `Reported on: ${date}`,
        `Supported by ${report.votes} ${report.votes === 1 ? 'resident' : 'residents'} in "Your Dobrich".`,
        `The report with photo and current status: ${link}`, '',
        'Please let me know what will be done.', '',
        'Kind regards',
      ]).filter((line, i, all) => line !== '' || all[i - 1] !== '').join('\n')
  const mailto = `mailto:${CITY_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${subject}\n\n${text}`)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2200)
    } catch {
      window.prompt(bg ? 'Копирайте текста на сигнала:' : 'Copy the report text:', `${subject}\n\n${text}`)
    }
  }

  return (
    <div className={`send-city ${compact ? 'send-city-compact' : ''}`}>
      <a className={className} href={mailto} title={bg ? 'Отваря имейл до общината с попълнен сигнал' : 'Opens an e-mail to the municipality with the report filled in'}>
        <Mail size={15} aria-hidden /> {bg ? 'Изпрати на общината' : 'Send to the municipality'}
      </a>
      <button type="button" className={className} onClick={() => void copy()} title={bg ? 'За формата за сигнали на общината' : "For the municipality's own report form"}>
        {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />} {copied ? (bg ? 'Копирано' : 'Copied') : (bg ? 'Копирай сигнала' : 'Copy report')}
      </button>
      {!compact && <a className="send-city-site" href={CITY_SITE} target="_blank" rel="noreferrer">dobrich.bg ↗</a>}
    </div>
  )
}
