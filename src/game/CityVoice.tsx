import { MessagesSquare } from 'lucide-react'
import { Panel } from '../components/Panel'
import { useLang } from '../i18n'
import type { Issue } from '../types'
import type { Mayor } from './useMayor'
import { voiceName } from './voices'

/** "Voice of the city": what (invented) residents say about the mayor's work. Click a message to see its report. */
export function CityVoice({ mayor, issues, onPickIssue }: { mayor: Mayor; issues: Issue[]; onPickIssue: (issue: Issue) => void }) {
  const { t, tf, lang, issueTitle } = useLang()
  const feed = mayor.state?.feed ?? []
  // Until residents have something to say, the office gets the room.
  if (feed.length === 0) return null

  return (
    // Folded at first, so the office keeps its room; the count says there is something to read.
    <Panel title={`${t('cityVoice')} · ${feed.length}`} icon={<MessagesSquare size={16} />} className="voice-panel" collapsible startClosed rememberAs="city-voice">
      <ul className="voice-list">
          {feed.slice(0, 15).map((v) => {
            const issue = v.issueId ? issues.find((i) => i.id === v.issueId) : undefined
            const name = voiceName(v.who, lang)
            const body = (
              <>
                <span className={`voice-avatar tone-${v.tone}`} aria-hidden>{name.charAt(0)}</span>
                <span className="voice-body">
                  <span className="voice-meta">
                    <b>{name}</b>
                    <span>{tf('voiceWeek', { week: v.week })}</span>
                  </span>
                  <span className="voice-text">{tf(v.key, { ...v.vars, issue: issue ? issueTitle(issue) : '…' })}</span>
                </span>
              </>
            )
            return (
              <li key={v.id}>
                {issue ? (
                  <button type="button" className="voice-row" onClick={() => onPickIssue(issue)}>{body}</button>
                ) : (
                  <div className="voice-row">{body}</div>
                )}
              </li>
            )
          })}
      </ul>
    </Panel>
  )
}
