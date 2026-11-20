import { localDay } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { REMINDER_WORDS } from './locale/index.ts'
import { useReminders } from './RemindersProvider.tsx'
import styles from './Reminders.module.css'
import { whenLabel } from './when.ts'

/**
 * **The bell on a note that has a reminder** (FIELD-1C) — when it rings next, and the two facts of its last ring that
 * he must not miss: it rang late («دیرکرد»), or its Telegram message did not go («ارسال نشد»). Nothing for a note
 * without one; a done reminder is hidden, kept.
 */
export function ReminderBell({ cardId }: { cardId: string }) {
  const words = useWords(REMINDER_WORDS)
  const reminder = useReminders().ofCard(cardId)
  if (reminder === null) return null
  const when = whenLabel(reminder, localDay())
  return (
    <span className={styles.bell} title={words.bell(when)} data-reminder-bell={reminder.status}>
      <Icon name="bell" size="glyph" />
      <bdi dir="ltr">{when}</bdi>
      {reminder.late && reminder.fired_at !== null && <span className={styles.mark} data-reminder-late>{words.late}</span>}
      {reminder.telegram_state === 'failed' && <span className={styles.mark} data-reminder-unsent>{words.unsent}</span>}
    </span>
  )
}
