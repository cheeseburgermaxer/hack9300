import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { getMusicState, subscribeMusic } from '../game/musicPlayer'
import { useGraphicsPreset, type GraphicsPreset } from '../map/graphics'
import { setDevMode } from './devMode'
import './dev.css'

// The developer panel: frames per second, the slowest recent frame, long tasks and memory,
// what music plays, the graphics preset, and whatever test buttons the current screen adds.

function usePerf() {
  const [stats, setStats] = useState({ fps: 0, worst: 0, p95: 0, longTasks: 0, heap: 0, nodes: 0 })
  useEffect(() => {
    const times: number[] = []
    let last = performance.now()
    let frame = 0
    let longTasks = 0
    let observer: PerformanceObserver | null = null
    try {
      observer = new PerformanceObserver((list) => { longTasks += list.getEntries().length })
      observer.observe({ type: 'longtask' })
    } catch {
      // Not every browser reports long tasks.
    }
    const loop = (now: number) => {
      times.push(now - last)
      last = now
      if (times.length > 120) times.shift()
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    const timer = window.setInterval(() => {
      const sorted = [...times].sort((a, b) => a - b)
      const average = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length)
      const memory = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
      setStats({
        fps: Math.round(1000 / Math.max(1, average)),
        worst: Math.round(sorted.at(-1) ?? 0),
        p95: Math.round(sorted[Math.floor(sorted.length * 0.95)] ?? 0),
        longTasks,
        heap: memory ? Math.round(memory.usedJSHeapSize / 1048576) : 0,
        nodes: document.getElementsByTagName('*').length,
      })
      longTasks = 0
    }, 1000)
    return () => {
      cancelAnimationFrame(frame)
      window.clearInterval(timer)
      observer?.disconnect()
    }
  }, [])
  return stats
}

export interface DevAction {
  label: string
  run: () => void
}

export function DevPanel({ title, actions = [], info }: { title: string; actions?: DevAction[]; info?: ReactNode }) {
  const perf = usePerf()
  const music = useSyncExternalStore(subscribeMusic, getMusicState)
  const [graphics, setGraphics] = useGraphicsPreset()
  const [open, setOpen] = useState(true)
  const panel = useRef<HTMLDivElement>(null)
  const tone = perf.fps >= 50 ? 'good' : perf.fps >= 30 ? 'ok' : 'bad'
  return (
    <div ref={panel} className={`dev ${open ? '' : 'dev-closed'}`} role="region" aria-label="Developer mode">
      <header className="dev-head">
        <b>DEV · {title}</b>
        <span className={`dev-fps dev-${tone}`}>{perf.fps} fps</span>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? '–' : '+'}</button>
        <button type="button" onClick={() => setDevMode(false)} title="Ctrl+Shift+D">✕</button>
      </header>
      {open && (
        <>
          <dl className="dev-stats">
            <dt>p95 / worst</dt><dd>{perf.p95} / {perf.worst} ms</dd>
            <dt>long tasks/s</dt><dd>{perf.longTasks}</dd>
            {perf.heap > 0 && <><dt>JS heap</dt><dd>{perf.heap} MB</dd></>}
            <dt>DOM nodes</dt><dd>{perf.nodes}</dd>
            <dt>music</dt><dd>{music.id} · {music.style}{music.following ? '' : ' · manual'} · {music.status}</dd>
          </dl>
          <div className="dev-row">
            {(['low', 'high', 'max'] as GraphicsPreset[]).map((g) => (
              <button key={g} type="button" className={graphics === g ? 'is-on' : ''} onClick={() => setGraphics(g)}>{g}</button>
            ))}
          </div>
          {info && <div className="dev-info">{info}</div>}
          {actions.length > 0 && (
            <div className="dev-actions">
              {actions.map((a) => <button key={a.label} type="button" onClick={a.run}>{a.label}</button>)}
            </div>
          )}
        </>
      )}
    </div>
  )
}
