import type { ReactNode } from 'react'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { clockTime } from '../cards/time.ts'
import { alertNotes, alertText, pushNote } from './alertText.ts'
import type en from './locale/en.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'
import { useAlerts } from './useAlerts.ts'
import styles from './AlertStrip.module.css'

/**
 * **What the live guard fired on this day, and — today — what it is doing** (5L-A, spec §2: "a banner on the day
 * view for everything"). Under the day's caption, beside the daily-limit note it grew out of.
 *
 * - **A row per alert**: when, which rule, and the figures it was measured from. Dense, like the journal it sits in.
 * - **No colour.** Profit and loss are the only saturated colours here (D-031), and a broken rule deliberately gets
 *   none (D-140): the level is carried by the row's weight and its rule, and the words carry the meaning.
 * - **Today, one line says what the guard is doing** — a silent guard must be told apart from one that is not running.
 *   A past day shows its alerts and no status: nothing about now belongs to it.
 * - **An alert that did not reach his phone says so** (5L-A-2), and an account no alert can reach his phone from says
 *   that once, in a line of its own.
 * - **Nothing at all** when this process runs no guard and the day has no alerts.
 *
 * It warns. It never blocks a save and never touches MetaTrader (spec §1.1, §1.3).
 */
export function AlertStrip({ accountId, day, today, currency }: { accountId: string; day: string; today: string; currency: string }) {
  const words = useWords(LIVE_GUARD_WORDS)
  const live = day === today
  const { data } = useAlerts(accountId, day, live)
  if (data === null) return null

  const status = live ? guardLine(data.guard, accountId, words) : null
  if (data.alerts.length === 0 && status === null) return null
  const phone = live ? phoneLine(data.guard, accountId, words) : null
  const pushes = new Map(data.pushes.map((push) => [push.alert_id, push]))

  return (
    <section className={styles.strip} aria-label={words.title} data-alert-strip>
      {status !== null && (
        <p className={styles.status} role="status" data-guard={data.guard.state}>
          {status}
        </p>
      )}
      {phone !== null && (
        <p className={styles.status} data-phone={phone.reader}>
          {phone.line}
        </p>
      )}
      {data.alerts.length > 0 && (
        <ul className={styles.alerts} role={live ? 'log' : undefined}>
          {data.alerts.map((alert) => (
            <li key={alert.id} className={styles.alert} data-alert={alert.rule} data-alert-level={alert.level}>
              <time className={styles.time} dir="ltr">{clockTime(alert.occurred_at)}</time>
              <span className={styles.rule} dir="ltr">{alert.rule}</span>
              <span className={styles.text}>
                {alertText(alert, words, currency)}
                {alertNotes(alert, words).map((note, index) => (
                  <span key={index} className={styles.note}> {note}</span>
                ))}
                <Unsent note={pushNote(pushes.get(alert.id), words)} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** An alert that did not reach his phone says so, in the row's own weight: it is a fact about the alert, not a colour. */
function Unsent({ note }: { note: ReactNode }) {
  return note === null ? null : <span className={styles.unsent} data-push="unsent"> {note}</span>
}

/**
 * Whether an alert can reach his phone from this account — a second line, and only when it cannot: no recorder has
 * ever run for the login (expert advisors forbidden there), or the recorder has stopped answering.
 */
function phoneLine(guard: GuardStatus, accountId: string, words: Words<typeof en>): { reader: string; line: ReactNode } | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId || guard.reader === 'answering') return null
  return { reader: guard.reader, line: guard.reader === 'never' ? words.guard.noRecorder : words.guard.recorderSilent }
}

/** The one line about the guard itself; null when there is nothing to say (no guard runs in this process). */
function guardLine(guard: GuardStatus, accountId: string, words: Words<typeof en>): ReactNode {
  if (guard.state === 'off') return null
  if (guard.state === 'absent') return words.guard[guard.reason]
  if (guard.state === 'unbound') return words.guard.unbound(String(guard.login))
  if (guard.state !== 'watching') return words.guard[guard.state]
  if (guard.account_id !== accountId) return words.guard.otherAccount
  if (guard.unpriced.length > 0) return words.guard.unpriced(guard.unpriced.join(', '))
  if (guard.unavailable.length > 0) return words.guard.unavailable(guard.unavailable.join(', '))
  return words.guard.watching(clockTime(guard.at))
}
