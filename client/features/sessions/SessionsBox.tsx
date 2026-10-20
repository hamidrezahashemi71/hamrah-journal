import { useState } from 'react'

import { useMinuteNow } from '../../app/clock/useMinuteNow.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { SideBox } from '../side-column/SideBox.tsx'
import { SESSIONS_WORDS } from './locale/index.ts'
import { SessionDetail } from './SessionDetail.tsx'
import { sessionLines } from './sessionLines.ts'
import styles from './Sessions.module.css'
import { readSessionsOpen, writeSessionsOpen } from './sessionsOpen.ts'
import { useSessionNotes } from './useSessionNotes.ts'

/**
 * **«سشن‌های معاملاتی» — the exchanges open now, beside the day** (FIELD-3, D-634…D-637): above the position feed in the
 * side column, on every day's tab — it is about now, not the day shown. Each session by its own zone's hours; the
 * active ones in the text's own colour and weight with their time left, the rest muted with their next start on his
 * clock. On a weekend by the broker's calendar, every line muted under «بازار بسته». His note on a session is its
 * line's tooltip, marked by a dot. Folded to a rail by a press, remembered per browser under its own key.
 *
 * Read-only: nothing here reaches an alert, an export or the review.
 */
export function SessionsBox() {
  const words = useWords(SESSIONS_WORDS)
  const now = useMinuteNow()
  const notes = useSessionNotes()
  const [open, setOpen] = useState(() => readSessionsOpen(() => window.localStorage))
  const { closed, lines } = sessionLines(now, notes)
  const active = closed ? 0 : lines.filter((line) => line.session.state === 'active').length
  const toggle = (next: boolean): void => {
    writeSessionsOpen(() => window.localStorage, next)
    setOpen(next)
  }

  return (
    <SideBox
      marker="data-sessions-box"
      title={words.title}
      closeLabel={words.close}
      railLabel={words.rail(active)}
      railIcon={
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      }
      railCount={<bdi dir="ltr" data-sessions-count>{active}</bdi>}
      open={open}
      onToggle={toggle}
    >
      {closed && <p className={styles.closed} data-sessions-closed>{words.closed}</p>}
      <ul className={styles.list}>
        {lines.map((line) => (
          <li key={line.session.id} className={styles.line} title={line.note ?? undefined}
            data-session={line.session.id} data-session-state={closed ? 'closed' : line.session.state}>
            <SessionDetail line={line} closed={closed} />
          </li>
        ))}
      </ul>
    </SideBox>
  )
}
