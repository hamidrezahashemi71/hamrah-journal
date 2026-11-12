import type { ReactNode } from 'react'

import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { AlertPush } from '../../../shared/schemas/alert-push.ts'
import type { TelegramSend } from '../../../shared/schemas/telegram-send.ts'
import type { Words } from '../../app/locale/words.ts'
import { clockTime } from '../cards/time.ts'
import { useBalanceVeil } from '../day-rules/dayRules.ts'
import { alertNotes, alertText, pushNote, telegramNote } from './alertText.ts'
import { textOfNode } from './collapse.ts'
import type en from './locale/en.ts'
import styles from './AlertStrip.module.css'

/*
 * **An alert's row and its parts** — moved out of `AlertStrip.tsx` whole when «ساکت کردن امروز» (FIELD-1C) took that
 * file past the ~250-line rule. The strip decides what is shown; these say one alert.
 */

/**
 * One alert as its row: when, which rule, and the figures — with the mark of one that did not reach his phone or
 * Telegram, and the row's own action (5L-D: «نادیده» on a release).
 */
export function AlertRow({ alert, push, send, words, currency, action, silenced = false }: {
  alert: AlertEvent; push: AlertPush | undefined; send: TelegramSend | undefined; words: Words<typeof en>; currency: string; action: ReactNode
  /** His «ساکت تا پایان روز» on it (UX-8 B1): drawn quiet, still in the list. */
  silenced?: boolean
}) {
  const unsent = [pushNote(push, words), telegramNote(send, words)].filter((note) => note !== null)
  return (
    <li className={styles.alert} data-alert={alert.rule} data-alert-level={alert.level} data-alert-silenced={silenced ? '' : undefined}>
      <time className={styles.time} dir="ltr">{clockTime(alert.occurred_at)}</time>
      <span className={styles.rule} dir="ltr">{alert.rule}</span>
      <AlertSentence alert={alert} words={words} currency={currency} unsent={unsent.length === 0 ? null : <>{unsent.map((note, index) => <span key={index}>{index > 0 ? ' ' : ''}{note}</span>)}</>} />
      <Actions>{action}</Actions>
    </li>
  )
}

/** A line's buttons in one cell of its grid — «نادیده» and «ساکت کردن امروز» side by side — and no cell when there are none. */
export function Actions({ children }: { children: ReactNode }) {
  return <span className={styles.actions}>{children}</span>
}

/** An alert's sentence and what follows it — the same words on a row and on the line that stands for a run of them. */
export function AlertSentence({ alert, words, currency, unsent = null }: { alert: AlertEvent; words: Words<typeof en>; currency: string; unsent?: ReactNode }) {
  // G8 (D-667): with the balance hidden today, a sentence of today's says no outcome in money — nor its tooltip.
  const veiled = useBalanceVeil(alert.account_id).veiled(alert.day)
  return (
    // One line in the strip (FIELD-3, D-638): what does not fit is cut, and the tooltip holds the sentence whole.
    <span className={styles.text} title={textOfNode([alertText(alert, words, currency, veiled), ' ', ...alertNotes(alert, words, currency, veiled)])}>
      {alertText(alert, words, currency, veiled)}
      {alertNotes(alert, words, currency, veiled).map((note, index) => (
        <span key={index} className={styles.note}> {note}</span>
      ))}
      <Unsent note={unsent} />
    </span>
  )
}

/** An alert that did not reach his phone says so, in the row's own weight: it is a fact about the alert, not a colour. */
function Unsent({ note }: { note: ReactNode }) {
  return note === null ? null : <span className={styles.unsent} data-push="unsent"> {note}</span>
}
