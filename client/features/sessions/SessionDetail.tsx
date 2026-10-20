import { countdownParts } from '../../../shared/sessions/sessions.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { SESSIONS_WORDS } from './locale/index.ts'
import type { SessionLine } from './sessionLines.ts'
import styles from './Sessions.module.css'

/**
 * **A session's name, its note's dot, and what it is doing** (FIELD-3, D-636) — the one rendering both views use. Active:
 * the time left; upcoming: his local start time; past: the name alone. The note is the caller's tooltip.
 */
export function SessionDetail({ line, closed }: { line: SessionLine; closed: boolean }) {
  const words = useWords(SESSIONS_WORDS)
  const { session } = line
  const left = session.state === 'active' ? countdownParts(session.endsInMin) : null
  return (
    <>
      <span className={styles.name}>{words.names[session.id]}</span>
      {line.note !== null && <span className={styles.dot} aria-hidden="true" data-session-note-dot />}
      {!closed && left !== null && <span className={styles.when} data-session-left>{words.left(left.h, left.m)}</span>}
      {!closed && line.startsAt !== null && session.state === 'upcoming' && (
        <span className={styles.when} data-session-starts>{words.starts(line.startsAt, line.startsOn)}</span>
      )}
    </>
  )
}
