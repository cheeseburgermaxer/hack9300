import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useLang } from '../i18n'
import { useMotion } from '../motion'
import { electionText, termRecap } from './electionText'
import type { TrackId } from './musicCatalog'
import './election.css'

type ElectionNightProps = {
  approval: number
  history: number[]
  term: number
  impeached: boolean
  legacy: string
  /** Repairs finished and council goals met this term, for the recap */
  fixed: number
  goals: number
  onMusicCue: (id: TrackId) => void
  onClose: () => void
}

const COUNT_TIME = 4000
const percentFormat = {
  bg: new Intl.NumberFormat('bg', { style: 'percent', maximumFractionDigits: 1 }),
  en: new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 }),
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function drawElection() {
  return {
    rivalIndex: Math.floor(Math.random() * electionText.bg.rivals.length),
    bias: Math.random() * 12 - 6,
    others: 3 + Math.floor(Math.random() * 6),
    swingDirection: Math.random() < 0.5 ? -1 : 1,
  }
}

function ApprovalChart({ history, lang }: { history: number[]; lang: 'bg' | 'en' }) {
  const text = electionText[lang]
  const coordinates = history.map((value, week) => [
    history.length === 1 ? 80 : 4 + 152 * week / (history.length - 1),
    36 - 32 * clamp(value, 0, 100) / 100,
  ])
  const [lastX, lastY] = coordinates[coordinates.length - 1]
  const format = (value: number) => percentFormat[lang].format(value / 100)
  const latest = format(history[history.length - 1])

  return (
    <figure className="election-night__history">
      <figcaption>{text.approval} <strong aria-hidden="true">{latest}</strong></figcaption>
      <svg viewBox="0 0 160 40" role="img" aria-label={text.approvalChart(format(history[0]), latest)}>
        <path className="election-night__chart-grid" d="M4 4h152M4 20h152M4 36h152" />
        <polyline className="election-night__chart-line" points={coordinates.map(([x, y]) => `${x},${y}`).join(' ')} />
        <circle cx={lastX} cy={lastY} r="2.5" />
      </svg>
    </figure>
  )
}

/**
 * Copies text the old way, through a hidden text field. The field goes inside the open modal
 * dialog, because everything outside it is inert and cannot be selected.
 */
function copyWithSelection(text: string, host: HTMLElement | null) {
  if (!host) return false
  const field = document.createElement('textarea')
  field.value = text
  field.setAttribute('readonly', '')
  field.style.position = 'fixed'
  field.style.opacity = '0'
  host.append(field)
  field.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    field.remove()
  }
}

function VoteBar({ share }: { share: number }) {
  return (
    <div className="election-night__vote-bar" aria-hidden="true">
      <span style={{ width: `${share}%` }} />
    </div>
  )
}

function FallingPaper({ won }: { won: boolean }) {
  return (
    <div className={`election-night__paper ${won ? 'is-confetti' : 'is-ballots'}`} aria-hidden="true">
      {Array.from({ length: won ? 34 : 18 }, (_, index) => (
        <span key={index} style={{
          '--paper-x': `${(index * 37 + 11) % 100}%`,
          '--paper-drift': `${(index * 43) % 170 - 85}px`,
          '--paper-spin': `${(index % 2 ? -1 : 1) * (130 + index % 5 * 75)}deg`,
          '--paper-delay': `${(index * 97) % 1050}ms`,
          '--paper-duration': `${(won ? 1550 : 2540) + (index * 83) % 900}ms`,
        } as CSSProperties} />
      ))}
    </div>
  )
}

function ElectionBroadcast({ approval, history, term, impeached, legacy, fixed, goals, onMusicCue, onClose }: ElectionNightProps) {
  const { lang } = useLang()
  const motion = useMotion()
  const text = electionText[lang]
  const headingId = useId()
  const removalId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const copyRef = useRef<HTMLButtonElement>(null)
  const [copied, setCopied] = useState<'done' | 'failed' | null>(null)
  const [draw] = useState(drawElection)
  const [progress, setProgress] = useState(() => motion === 'calm' ? 1 : 0)
  const finished = progress === 1
  const revealed = finished || motion === 'calm'

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    buttonRef.current?.focus({ preventScroll: true })
    return () => dialog.close()
  }, [])

  useEffect(() => {
    if (finished) return
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const next = motion === 'calm' ? 1 : clamp((now - start) / COUNT_TIME, 0, 1)
      setProgress(next)
      if (next < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [finished, motion])

  const rival = text.rivals[draw.rivalIndex]
  const available = 100 - draw.others
  const sampledPlayer = Math.round(clamp(approval * 0.8 + draw.bias + 10, 5, 92) * 10)
  // Keep the published result decisive even if the rounded shares land on a tie.
  const playerTenths = sampledPlayer * 2 === available * 10 ? sampledPlayer + draw.swingDirection : sampledPlayer
  const player = impeached ? 0 : playerTenths / 10
  const won = !impeached && playerTenths * 2 > available * 10
  const resultMusic = impeached ? 'removed-from-office' : won ? 'election-victory' : 'election-defeat'
  useEffect(() => onMusicCue(revealed ? resultMusic : 'vote-count'), [onMusicCue, revealed, resultMusic])
  const winner = won ? text.victory : text.defeat(rival.name)
  const closingLine = impeached ? text.removalLegacy : won ? text.winLegacy : text.lossLegacy

  const counted = revealed ? 1 : 1 - (1 - progress) ** 1.65
  const midpoint = available / 2
  // Early precincts swing around a narrow margin before settling into the final result.
  const swing = 6 * draw.swingDirection * Math.sin(progress * Math.PI * 5 + 0.8) * (1 - progress)
  const estimate = clamp(midpoint + (player - midpoint) * progress ** 2.8 + swing, 0, available)
  const playerShare = (impeached ? 0 : revealed ? player : estimate) * counted
  const rivalShare = available * counted - playerShare
  const reporting = Math.floor(counted * 100)
  const format = (value: number) => percentFormat[lang].format(value / 100)

  const copyRecap = async () => {
    const recap = termRecap({ lang, term, history, fixed, goals, result: winner, impeached, legacy })
    try {
      await navigator.clipboard.writeText(recap)
      setCopied('done')
    } catch {
      // No clipboard permission (plain http, embedded page): fall back to a selected text field.
      setCopied(copyWithSelection(recap, dialogRef.current) ? 'done' : 'failed')
      // Selecting the field took the focus; give it back to the button.
      copyRef.current?.focus({ preventScroll: true })
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className={won ? 'election-night is-win' : 'election-night'}
      lang={lang}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      aria-describedby={impeached ? removalId : undefined}
      data-election-motion={motion}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Tab') {
          // Keep focus inside: the results, the copy button (once shown) and the main button.
          event.preventDefault()
          const stops = [contentRef.current, copyRef.current, buttonRef.current].filter((el) => el !== null)
          const at = stops.findIndex((el) => el === event.target)
          const step = event.shiftKey ? -1 : 1
          stops[(Math.max(at, 0) + step + stops.length) % stops.length]?.focus({ preventScroll: true })
        }
      }}
    >
      <div className="election-night__screen">
        <header className="election-night__station">
          <strong>{text.channel}</strong>
          <span className="election-night__live">{text.live}</span>
          <span className="election-night__term">{text.term(term)}</span>
        </header>

        <div ref={contentRef} className="election-night__content" role="region" aria-label={text.results} tabIndex={0}>
          <h2 id={headingId} className="election-night__headline">{impeached ? text.byElection : text.headline}</h2>
          {impeached && <p id={removalId} className="election-night__removal">{text.removed}</p>}

          <div className="election-night__reporting">
            <label htmlFor={`${headingId}-count`}>{text.precincts}</label>
            <progress id={`${headingId}-count`} max={100} value={reporting} />
            <strong aria-hidden="true">{format(reporting)}</strong>
          </div>

          <div role="status" aria-atomic="true">
            {revealed && <p className="election-night__winner">{winner}</p>}
          </div>

          <div className="election-night__candidates">
            <article className="election-night__candidate election-night__candidate--player">
              <p className="election-night__candidate-role">{text.incumbent}</p>
              <h3>{text.you}</h3>
              {!impeached && <strong className="election-night__share">{format(playerShare)}</strong>}
              {impeached ? <p className="election-night__slogan">{text.outOfRace}</p> : <VoteBar share={playerShare} />}
            </article>
            <article className="election-night__candidate election-night__candidate--rival">
              <p className="election-night__candidate-role">{rival.role}</p>
              <h3>{rival.name}</h3>
              <strong className="election-night__share">{format(rivalShare)}</strong>
              <VoteBar share={rivalShare} />
              <p className="election-night__slogan"><q>{rival.slogan}</q></p>
            </article>
          </div>
          <p className="election-night__others">{text.others} <strong>{format(draw.others * counted)}</strong></p>

          {revealed && (
            <section className="election-night__legacy">
              <div>
                <p className="election-night__legacy-label">{text.remember}</p>
                <h3>{legacy}</h3>
                <p className="election-night__closing">{closingLine}</p>
              </div>
              {history.length > 0 && <ApprovalChart history={history} lang={lang} />}
            </section>
          )}
        </div>

        <footer className="election-night__footer">
          {revealed && (
            <button ref={copyRef} type="button" className="election-night__copy" onClick={() => void copyRecap()}>
              {copied === 'done' ? text.recapCopied : copied === 'failed' ? text.recapFailed : text.copyRecap}
            </button>
          )}
          <span className="sr-only" role="status">{copied === 'done' ? text.recapCopied : copied === 'failed' ? text.recapFailed : ''}</span>
          <button ref={buttonRef} type="button" className={revealed ? 'is-continue' : undefined}
            onClick={() => revealed ? onClose() : setProgress(1)}>
            {revealed ? text.continue : text.skip}
            <span aria-hidden="true">{revealed ? '→' : '»'}</span>
          </button>
        </footer>
        {revealed && motion === 'full' && <FallingPaper won={won} />}
      </div>
    </dialog>
  )
}

export function ElectionNight(props: ElectionNightProps) {
  return <ElectionBroadcast key={props.term} {...props} />
}
