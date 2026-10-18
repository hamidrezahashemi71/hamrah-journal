import type { ReactNode } from 'react'

import { formatMinor } from '../../../shared/money.ts'
import type { BudgetStatus, GuardStatus } from '../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { AlertPush } from '../../../shared/schemas/alert-push.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { clockTime } from '../cards/time.ts'
import { SizingPanel } from '../sizing/SizingPanel.tsx'
import type { TelegramSend } from '../../../shared/schemas/telegram-send.ts'
import { alertNotes, alertText, pushNote, telegramNote } from './alertText.ts'
import { collapseRepeats, sameAs, textOfNode } from './collapse.ts'
import type en from './locale/en.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'
import { NewsToggle } from './NewsToggle.tsx'
import { useRecorded } from './recorded.ts'
import { useDayGuard } from './dayGuard.tsx'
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
 * - **Today, the daily risk budget in one line** (5L-B1): the budget, the risk used and what is left — or, when the
 *   risk used is not known, why — and the profit lock's state. An account judged from the connector alone says so.
 * - **Today, the sizing panel as a fold** (5L-B2, `features/sizing/`): what the next entry may risk, from the same status.
 * - **Consecutive repeats of one alert are one row** (`collapse.ts`, PLAN-1): `22:21–22:25 · R13a ×5` and the sentence
 *   once, opening to the five rows. Display only — every row is still in the page, and nothing is written.
 * - **Nothing at all** when this process runs no guard and the day has no alerts.
 *
 * It warns. It never blocks a save and never touches MetaTrader (spec §1.1, §1.3).
 */
export function AlertStrip({ accountId, accountName, day, today, currency, instruments, onRecorded }: {
  accountId: string
  /** Named in the sizing panel's source line: whose definition sized the entry. */
  accountName: string
  day: string
  today: string
  currency: string
  /** The guard wrote a card by itself (5L-B): the page re-reads its cards and the reconciliation (`recorded.ts`). */
  onRecorded?: () => void
  /** This account's definitions (0027), for the sizing panel's symbols and scales. */
  instruments: readonly Instrument[]
}) {
  const words = useWords(LIVE_GUARD_WORDS)
  const live = day === today
  // The day panel's one read of the guard (`dayGuard.tsx`), shared with the open #trade cards (FIELD-1B).
  const guard = useDayGuard()
  const data = guard?.alerts.data ?? null
  useRecorded(live ? (data?.guard ?? null) : null, accountId, onRecorded)
  if (guard === null || data === null) return null
  const { weights, alerts: { reload } } = guard

  const status = live ? guardLine(data.guard, accountId, words) : null
  if (data.alerts.length === 0 && status === null) return null
  const phone = live ? phoneLine(data.guard, accountId, words) : null
  const budget = live ? budgetLines(data.guard, accountId, words, currency) : []
  const pushes = new Map(data.pushes.map((push) => [push.alert_id, push]))
  const sends = new Map(data.telegram.map((send) => [send.alert_id, send]))
  const ignored = new Set(data.ignored_news)
  const lookouts = live ? lookoutLines(data.guard, accountId, words) : []
  const row = (alert: AlertEvent) => (
    <AlertRow key={alert.id} alert={alert} push={pushes.get(alert.id)} send={sends.get(alert.id)} words={words} currency={currency}
      action={<NewsToggle alert={alert} accountId={accountId} ignored={ignored} words={words} onChanged={reload} />} />
  )

  return (
    <section className={styles.strip} aria-label={words.title} data-alert-strip>
      {status !== null && (
        <p className={styles.status} role="status" data-guard={data.guard.state}>
          {status}
        </p>
      )}
      {budget.length > 0 && (
        <p className={styles.status} data-budget>
          {budget.map((part, index) => (
            <span key={index}>{index > 0 ? ' ' : ''}{part}</span>
          ))}
        </p>
      )}
      {phone !== null && (
        <p className={styles.status} data-phone={phone.reader}>
          {phone.line}
        </p>
      )}
      {lookouts.map(({ key, line }) => <p key={key} className={styles.status} data-lookout={key}>{line}</p>)}
      {/* The size of the next entry (5L-B2): today, while the guard is watching this account. It writes nothing. */}
      {live && data.guard.state === 'watching' && data.guard.account_id === accountId && (
        <SizingPanel budget={data.guard.budget} sizing={data.guard.sizing} instruments={instruments} accountName={accountName} currency={currency}
          weights={weights} balanceAtDayStartMinor={data.guard.balance_at_day_start_minor} />
      )}
      {data.alerts.length > 0 && (
        <ul className={styles.alerts} role={live ? 'log' : undefined}>
          {collapseRepeats(data.alerts, (alert) => ({
            // The same thing said again: the rule, its level, and the words on screen. One that did not reach his phone stands alone.
            same: sameAs(alert.rule, alert.level, textOfNode(alertText(alert, words, currency)), textOfNode(alertNotes(alert, words, currency))),
            standsAlone: pushNote(pushes.get(alert.id), words) !== null || telegramNote(sends.get(alert.id), words) !== null,
          })).map((run) => {
            const [first, last] = [run[0], run.at(-1)]
            if (first === undefined || last === undefined) return null
            if (run.length === 1) return row(first)
            return (
              <li key={first.id} data-alert-run={first.rule} data-alert-run-count={run.length}>
                <details className={styles.run}>
                  <summary className={styles.alert} data-alert-level={first.level}>
                    <time className={styles.time} dir="ltr">{clockTime(first.occurred_at)}–{clockTime(last.occurred_at)}</time>
                    <span className={styles.rule} dir="ltr">{first.rule} ×{run.length}</span>
                    <AlertSentence alert={first} words={words} currency={currency} />
                  </summary>
                  <ul className={styles.alerts}>
                    {run.map(row)}
                  </ul>
                </details>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/**
 * One alert as its row: when, which rule, and the figures — with the mark of one that did not reach his phone or
 * Telegram, and the row's own action (5L-D: «نادیده» on a release).
 */
function AlertRow({ alert, push, send, words, currency, action }: {
  alert: AlertEvent; push: AlertPush | undefined; send: TelegramSend | undefined; words: Words<typeof en>; currency: string; action: ReactNode
}) {
  const unsent = [pushNote(push, words), telegramNote(send, words)].filter((note) => note !== null)
  return (
    <li className={styles.alert} data-alert={alert.rule} data-alert-level={alert.level}>
      <time className={styles.time} dir="ltr">{clockTime(alert.occurred_at)}</time>
      <span className={styles.rule} dir="ltr">{alert.rule}</span>
      <AlertSentence alert={alert} words={words} currency={currency} unsent={unsent.length === 0 ? null : <>{unsent.map((note, index) => <span key={index}>{index > 0 ? ' ' : ''}{note}</span>)}</>} />
      {action}
    </li>
  )
}

/** An alert's sentence and what follows it — the same words on a row and on the line that stands for a run of them. */
function AlertSentence({ alert, words, currency, unsent = null }: { alert: AlertEvent; words: Words<typeof en>; currency: string; unsent?: ReactNode }) {
  return (
    <span className={styles.text}>
      {alertText(alert, words, currency)}
      {alertNotes(alert, words, currency).map((note, index) => (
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

/**
 * Whether an alert can reach his phone from this account — a second line, and only when it cannot: no recorder has
 * ever run for the login (expert advisors forbidden there), or the recorder has stopped answering.
 */
function phoneLine(guard: GuardStatus, accountId: string, words: Words<typeof en>): { reader: string; line: ReactNode } | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId || guard.reader === 'answering') return null
  return { reader: guard.reader, line: guard.reader === 'never' ? words.guard.noRecorder : words.guard.recorderSilent }
}

/**
 * What the news and the price alerts can see right now (5L-D) — a line only when they cannot: no calendar from the
 * recorder, a calendar it stopped rewriting, or armed price alerts with no usable price. Never a silent "all clear".
 */
function lookoutLines(guard: GuardStatus, accountId: string, words: Words<typeof en>): { key: string; line: ReactNode }[] {
  if (guard.state !== 'watching' || guard.account_id !== accountId) return []
  return [
    ...(guard.calendar === 'none' ? [{ key: 'calendar-none', line: words.guard.calendarNone }] : []),
    ...(guard.calendar === 'stale' ? [{ key: 'calendar-stale', line: words.guard.calendarStale }] : []),
    ...(guard.price_unjudged.length > 0 ? [{ key: 'price-unjudged', line: words.guard.priceUnjudged(guard.price_unjudged.join(', ')) }] : []),
  ]
}

/**
 * The daily risk budget as sentences of one line, in order: the budget with what is used and left (or why that is not
 * known), that it is halved, the profit lock, and — on an account with no recorder — which rules it does without.
 * Empty when this account is not the one being watched, or today's deals were not read.
 */
function budgetLines(guard: GuardStatus, accountId: string, words: Words<typeof en>, currency: string): ReactNode[] {
  if (guard.state !== 'watching' || guard.account_id !== accountId) return []
  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  const connectorOnly = guard.no_recorder.length > 0 ? [words.guard.connectorOnly(guard.no_recorder.join(', '))] : []
  return [...(guard.budget === null ? [] : budgetParts(guard.budget, words, money)), ...connectorOnly]
}

function budgetParts(budget: BudgetStatus, words: Words<typeof en>, money: (minor: number) => string): ReactNode[] {
  const parts: ReactNode[] = []
  if (budget.budget_minor !== null) {
    parts.push(budget.used.state === 'known'
      ? words.guard.budget(money(budget.budget_minor), money(budget.used.used_minor), money(budget.budget_minor - budget.used.used_minor))
      : words.guard.budgetUnknown(money(budget.budget_minor), words.guard.unknown[budget.used.reason]))
    if (budget.halved) parts.push(words.guard.budgetHalved)
  }
  if (budget.lock !== null) {
    const { state, trigger_minor, level_minor, secured } = budget.lock
    if (state === 'waiting') parts.push(words.guard.lockWaiting(money(trigger_minor)))
    else if (secured.state === 'known') parts.push(words.guard.lockActive(money(secured.secured_minor), money(level_minor)))
    else parts.push(words.guard.lockActiveUnknown(money(level_minor)))
  }
  return parts
}

/** The one line about the guard itself; null when there is nothing to say (no guard runs in this process). */
function guardLine(guard: GuardStatus, accountId: string, words: Words<typeof en>): ReactNode {
  if (guard.state === 'off') return null
  if (guard.state === 'absent') return words.guard[guard.reason]
  if (guard.state === 'unbound') return words.guard.unbound(String(guard.login))
  if (guard.state !== 'watching') return words.guard[guard.state]
  if (guard.account_id !== accountId) return words.guard.otherAccount
  if (guard.unpriced.length > 0) return unpricedLine(guard.unpriced, guard.scale_differs, words)
  if (guard.unavailable.length > 0) return words.guard.unavailable(guard.unavailable.join(', '))
  return words.guard.watching(clockTime(guard.at))
}

/**
 * Why an open symbol's risk is not computed — two causes, each said truthfully (INSTR-1): the account does not define
 * the symbol, or defines it at another scale than its terminal quotes (`scale_differs`, a subset of `unpriced`).
 */
function unpricedLine(unpriced: readonly string[], scaleDiffers: readonly string[], words: Words<typeof en>): ReactNode {
  const notDefined = unpriced.filter((symbol) => !scaleDiffers.includes(symbol))
  return (
    <>
      {notDefined.length > 0 && <span data-guard-unpriced="not-defined">{words.guard.notDefined(notDefined.join(', '))}</span>}
      {notDefined.length > 0 && scaleDiffers.length > 0 && ' '}
      {scaleDiffers.length > 0 && <span data-guard-unpriced="scale-differs">{words.guard.scaleDiffers(scaleDiffers.join(', '))}</span>}
    </>
  )
}
