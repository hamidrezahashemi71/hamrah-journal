import type { ReactNode } from 'react'

import { formatMinor } from '../../../shared/money.ts'
import { floatingTenths, tenthsText } from '../../../shared/live-guard/prop.ts'
import type { BudgetStatus, GuardStatus } from '../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { clockTime } from '../cards/time.ts'
import { useBalanceVeil, useDayRules } from '../day-rules/dayRules.ts'
import { DAY_RULES_WORDS } from '../day-rules/locale/index.ts'
import { DayEndButton } from '../day-end/DayEndButton.tsx'
import { UntaggedToday } from '../plays/UntaggedToday.tsx'
import { dayGates } from '../sizing/gates.ts'
import { SIZING_WORDS } from '../sizing/locale/index.ts'
import { SizingPanel } from '../sizing/SizingPanel.tsx'
import { SURVIVE_WORDS } from '../survive/locale/index.ts'
import { surviveNotices } from '../survive/surviveText.ts'
import { AlertList } from './AlertList.tsx'
import { AlertRow } from './AlertRow.tsx'
import { alertNotes, alertText, pushNote, telegramNote } from './alertText.ts'
import { sameAs, textOfNode } from './collapse.ts'
import type en from './locale/en.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'
import { MuteTodayToggle } from './MuteTodayToggle.tsx'
import { isMuted } from './muted.ts'
import { NewsToggle } from './NewsToggle.tsx'
import { ceilingStripText } from './ceilingText.ts'
import { propStripText } from './propText.ts'
import { useDayGuard } from './dayGuard.tsx'
import { StripRows } from './StripRows.tsx'
import { NoInstrumentLine, useNoInstrument } from '../terminal/checklist/NoInstrument.tsx'
import { stripCondition } from '../plan-conditions/lines.ts'
import { PLAN_CONDITIONS_WORDS } from '../plan-conditions/locale/index.ts'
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
 *   once, opening to the five rows. Display only — every row is still in the page, and nothing is written. Its tooltip
 *   counts the rows the Telegram gate held back (FIELD-1C): «4 پیام به تلگرام فرستاده نشد».
 * - **The list is an accordion, folded by default** (FIELD-2, `AlertList`): one line of counts by level, and today's
 *   level-3 alerts under it. The lines above it — the guard, the budget, the phone, the sizing — are never folded.
 * - **One height on every day** (FIELD-3 item 2, D-638): those lines are reserved rows (`StripRows`), blank where they do
 *   not apply, and the alerts' area is fixed for each state of the fold — so the first card starts at the same point on
 *   a day of no alerts, of thirty, and while the read is on its way.
 * - **«ساکت کردن امروز» on a line that reached Telegram** (FIELD-1C, `MuteTodayToggle`), beside «نادیده».
 *
 * It warns. It never blocks a save and never touches MetaTrader (spec §1.1, §1.3).
 */
export function AlertStrip({ accountId, accountName, day, today, currency, instruments }: {
  accountId: string
  /** Named in the sizing panel's source line: whose definition sized the entry. */
  accountName: string
  day: string
  today: string
  currency: string
  /** This account's definitions (0027), for the sizing panel's symbols and scales. */
  instruments: readonly Instrument[]
}) {
  const words = useWords(LIVE_GUARD_WORDS)
  const dayRuleWords = useWords(DAY_RULES_WORDS)
  const sizingWords = useWords(SIZING_WORDS)
  const surviveWords = useWords(SURVIVE_WORDS)
  const conditionWords = useWords(PLAN_CONDITIONS_WORDS)
  const live = day === today
  // GREEN-2: Q1's gate for the sizing panel's row, and G8's veil over the budget's money — today's alone.
  const rules = useDayRules(accountId)
  // GREEN-3: the day ended and the missed-setup urge beside it, in the same rows — today's alone.
  const gates = live && rules !== null ? dayGates(rules, { q1: (mood) => dayRuleWords.gateRow(dayRuleWords.short[mood]), ...sizingWords.gates }) : []
  const veiled = useBalanceVeil(accountId).veiled(day)
  // The day panel's one read of the guard (`dayGuard.tsx`), shared with the open #trade cards (FIELD-1B).
  const guard = useDayGuard()
  const data = guard?.alerts.data ?? null
  const reload = guard?.alerts.reload ?? (() => undefined)
  // Today's lines, from the guard's status; a past day, or a read still on its way, has none — its rows stand blank.
  const now = live && data !== null ? data.guard : null
  // TERM-1 item 4: with no instrument the clock cannot be sampled — said once, as its cause, by the line above the rows.
  const noInstrument = useNoInstrument()
  const status = now === null || (noInstrument && now.state === 'clock') ? null : guardLine(now, accountId, words)
  const pushes = new Map((data?.pushes ?? []).map((push) => [push.alert_id, push]))
  const sends = new Map((data?.telegram ?? []).map((send) => [send.alert_id, send]))
  const skipped = new Set((data?.telegram_skips ?? []).map((skip) => skip.alert_id))
  const ignored = new Set(data?.ignored_news ?? [])
  const silenced = (alert: AlertEvent): boolean => isMuted(data?.muted_today ?? [], alert) // UX-8 B1: one silence, everywhere
  const mute = (alert: AlertEvent) => (
    <MuteTodayToggle alert={alert} muted={data?.muted_today ?? []} reachedTelegram={sends.has(alert.id) || skipped.has(alert.id)} words={words} onChanged={reload} />
  )
  const row = (alert: AlertEvent) => (
    <AlertRow key={alert.id} alert={alert} push={pushes.get(alert.id)} send={sends.get(alert.id)} words={words} currency={currency} silenced={silenced(alert)}
      action={<><NewsToggle alert={alert} accountId={accountId} ignored={ignored} words={words} onChanged={reload} />{mute(alert)}</>} />
  )

  return (
    <section className={styles.strip} aria-label={words.title} data-alert-strip>
      <NoInstrumentLine place="strip" />
      <StripRows
        guard={now === null || status === null ? null : { state: now.state, line: status }}
        condition={live ? stripCondition(data?.plan_conditions ?? [], conditionWords) : null}
        budget={now === null ? [] : budgetLines(now, accountId, words, veiled ? percentOfDayStart(now) : moneyIn(currency))}
        {...surviveNotices(now, accountId, data?.rule_findings, surviveWords)}
        prop={now === null ? null : propLine(now, accountId, words)}
        ceilings={now === null ? null : ceilingLine(now, accountId, words)}
        trades={now === null ? null : tradesLine(now, accountId, words)}
        phone={now === null ? null : phoneLine(now, accountId, words)}
        lookouts={now === null ? [] : lookoutLines(now, accountId, words)}
        dayEnd={live && rules !== null && rules.day !== null && <DayEndButton accountId={accountId} ended={rules.day_end} />} untagged={live && rules !== null && rules.day_end !== null && <UntaggedToday accountId={accountId} />}
        sizing={guard !== null && now?.state === 'watching' && now.account_id === accountId && (
          <SizingPanel budget={now.budget} sizing={now.sizing} prop={now.prop} propDrawdown={now.prop_drawdown ?? null} survive={now.survive ?? null} instruments={instruments} accountName={accountName} currency={currency}
            weights={guard.weights} balanceAtDayStartMinor={now.balance_at_day_start_minor}
            gates={gates} firstTouchWarning={rules?.first_touch_warning ?? null} />
        )}
      />
      <AlertList alerts={data?.alerts ?? []} known={data !== null} live={live} keyOf={(alert) => ({
        // The same thing said again: the rule, its level, and the words on screen. One that did not reach his phone stands alone.
        same: sameAs(alert.rule, alert.level, textOfNode(alertText(alert, words, currency)), textOfNode(alertNotes(alert, words, currency))),
        standsAlone: pushNote(pushes.get(alert.id), words) !== null || telegramNote(sends.get(alert.id), words) !== null,
      })} row={row} mute={mute} skipped={skipped} silenced={silenced} words={words} currency={currency} />
    </section>
  )
}

/** The budget's figures as money — what the strip says while the balance shows. */
const moneyIn = (currency: string) => (minor: number): string => `${formatMinor(minor)} ${currency}`

/**
 * **The budget's figures as percentages of the day's start balance** (G8, D-667) — what the strip says while the
 * balance is hidden: the operating numbers stay, the money that would tell the balance does not. Tenths of a percent,
 * integer arithmetic only, by the prop line's own rounding (`floatingTenths`: a loss rounded up in size). With no
 * start balance to measure by, a figure is «؟», never money.
 */
function percentOfDayStart(guard: GuardStatus) {
  const basis = guard.state === 'watching' ? guard.balance_at_day_start_minor : null
  return (minor: number): string => {
    const tenths = basis === null ? null : floatingTenths(minor, basis)
    return tenths === null ? '?' : `${tenths < 0 ? '−' : ''}${tenthsText(tenths)} %`
  }
}

/** «معامله n از max» (GREEN-2, Q2) — once he has set a most, and today's deals were read; full at the most. */
function tradesLine(guard: GuardStatus, accountId: string, words: Words<typeof en>): { line: ReactNode; full: boolean } | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId || guard.trades === null) return null
  const { n, max } = guard.trades
  return { line: words.guard.trades(String(n), String(max)), full: n >= max }
}

/** The prop firm's ceilings, as one line and its tooltip (PROP-2, D-676) — nothing while the guard watches another account. */
function ceilingLine(guard: GuardStatus, accountId: string, words: Words<typeof en>): { line: ReactNode; hint: string } | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId) return null
  const parts = ceilingStripText(guard.prop_drawdown, words)
  return parts === null ? null : { line: parts.map((part, index) => <span key={index}>{index > 0 ? ' · ' : ''}{part}</span>), hint: words.ceiling.strip.hint }
}

/** The prop firm's two limits, as one line and its tooltip (PROP-1, D-650) — nothing while the guard watches another account. */
function propLine(guard: GuardStatus, accountId: string, words: Words<typeof en>): { line: ReactNode; hint: string } | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId) return null
  const parts = propStripText(guard.prop, words)
  return parts === null ? null : { line: parts.map((part, index) => <span key={index}>{index > 0 ? ' · ' : ''}{part}</span>), hint: words.prop.strip.floatingHint }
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
function budgetLines(guard: GuardStatus, accountId: string, words: Words<typeof en>, money: (minor: number) => string): ReactNode[] {
  if (guard.state !== 'watching' || guard.account_id !== accountId) return []
  const connectorOnly = guard.no_recorder.length > 0 ? [words.guard.connectorOnly(guard.no_recorder.join(', '))] : []
  const opening = guard.day_basis === 'opening' ? [words.guard.openingBasis] : [] // D-829: what the day is judged from, said
  return [...opening, ...(guard.budget === null ? [] : budgetParts(guard.budget, words, money)), ...connectorOnly]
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
  if (guard.unavailable.length > 0) return (guard.day_basis === 'unknown' ? words.guard.basisUnknown : words.guard.unavailable)(guard.unavailable.join(', '))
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
