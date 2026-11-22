import { useState } from 'react'

import { canSnooze } from '../../../shared/reminders/schedule.ts'
import { localDay } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { navigate } from '../../app/useRoute.ts'
import { Button, useToast } from '../../design/index.ts'
import { Icon } from '../../design/icons/index.ts'
import { monthOf } from '../journal/month.ts'
import { doneReminder, snoozeReminder } from './api.ts'
import { REMINDER_WORDS } from './locale/index.ts'
import { remindersOfAccount } from './ofAccount.ts'
import { useReminders } from './RemindersProvider.tsx'
import styles from './Reminders.module.css'
import { whenLabel } from './when.ts'

/**
 * **«یادآورها» in the sidebar** (FIELD-1C): the open account's open reminders (§70 Q3, D-592), soonest first — when, and the note's first line — with
 * «10 دقیقه بعد» on one that has rung and «دیده شد» on every one (UX-11 item 27: the word; its `done` state unchanged). A press on the line opens
 * the note's day. Seen ones are hidden, kept. Empty, it says where a reminder is set (UX rule 8) — small and faint, beside a round «!» (item 26).
 */
export function SidebarReminders({ accountId }: { accountId: string | null }) {
  const words = useWords(REMINDER_WORDS)
  const { list: every, replace } = useReminders()
  const list = remindersOfAccount(every, accountId)
  const [busy, setBusy] = useState<string | null>(null)
  const say = useToast()
  const today = localDay()

  async function act(id: string, run: (id: string) => Promise<Parameters<typeof replace>[0]>): Promise<void> {
    setBusy(id)
    try {
      replace(await run(id))
    } catch {
      // The list stays as it was, and says so (DS-2 item 00, D-823): a press that did nothing is not left silent.
      say({ key: 'reminder-save', tone: 'error', text: words.error })
    } finally {
      setBusy(null)
    }
  }

  return (
    // A group inside the sidebar's navigation, not a page region: the day's own regions are the page's landmarks.
    <div role="group" aria-labelledby="sidebar-reminders" data-sidebar-reminders>
      <h2 className={styles.heading} id="sidebar-reminders">{words.list}</h2>
      {list.length === 0 && <p className={styles.empty} data-reminders-empty><Icon name="circleAlert" size="glyph" className={styles.emptyMark} />{words.empty}</p>}
      {list.length > 0 && (
        <ul className={styles.list}>
          {list.map(({ reminder, account_id, day, first_line }) => (
            <li key={reminder.id} className={styles.item} data-reminder-item={reminder.status}>
              {account_id !== null && day !== null
                ? (
                    <button type="button" className={styles.open} onClick={() => { navigate({ name: 'month', accountId: account_id, month: monthOf(day), day }) }}>
                      <bdi dir="ltr" className={styles.due}>{whenLabel(reminder, today)}</bdi>
                      <span className={styles.line} dir="auto">{first_line}</span>
                    </button>
                  )
                : (
                    // A waiting-list task's (WAIT-1, D-787): it belongs to no day, so there is nowhere to go.
                    <span className={styles.open} data-reminder-wait>
                      <bdi dir="ltr" className={styles.due}>{whenLabel(reminder, today)}</bdi>
                      <span className={styles.line} dir="auto">{first_line}</span>
                    </span>
                  )}
              {(reminder.late || reminder.telegram_state === 'failed') && (
                <span className={styles.note}>
                  {reminder.late && reminder.fired_at !== null && <span className={styles.mark}>{words.late} </span>}
                  {reminder.telegram_state === 'failed' && <span className={styles.mark}>{words.unsent}</span>}
                </span>
              )}
              <span className={styles.buttons}>
                {canSnooze(reminder) && <Button size="sm" variant="ghost" disabled={busy === reminder.id} data-reminder-snooze onClick={() => { void act(reminder.id, snoozeReminder) }}>{words.snooze}</Button>}
                <Button size="sm" variant="ghost" disabled={busy === reminder.id} data-reminder-done onClick={() => { void act(reminder.id, doneReminder) }}>{words.done}</Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
