import { useMinuteNow } from '../../app/clock/useMinuteNow.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { SESSIONS_WORDS } from './locale/index.ts'
import { SessionDetail } from './SessionDetail.tsx'
import { sessionLines } from './sessionLines.ts'
import styles from './Sessions.module.css'
import { useSessionNotes } from './useSessionNotes.ts'

/**
 * **The sessions on a screen with no side column** (FIELD-3, D-636): one line under the header's context row, the active
 * session(s) and their time left and nothing else — «بازار بسته» on a weekend. The row is reserved by the header's grid
 * whether or not anything is open, so the calendar below never moves with it. Drawn by the header only where the side
 * column is not: the box beside the day says it all there.
 */
export function SessionsStrip() {
  const words = useWords(SESSIONS_WORDS)
  const now = useMinuteNow()
  const notes = useSessionNotes()
  const { closed, lines } = sessionLines(now, notes)
  const active = closed ? [] : lines.filter((line) => line.session.state === 'active')
  return (
    <p className={styles.strip} aria-label={words.title} data-sessions-strip>
      {closed && <span className={styles.closed} data-sessions-closed>{words.closed}</span>}
      {active.map((line) => (
        <span key={line.session.id} className={styles.line} title={line.note ?? undefined} data-session={line.session.id} data-session-state="active">
          <SessionDetail line={line} closed={false} />
        </span>
      ))}
    </p>
  )
}
