import type { ReactNode } from 'react'

import { formatMinor } from '../../../../shared/money.ts'
import { floatingTenths, tenthsText } from '../../../../shared/live-guard/prop.ts'
import type { BudgetStatus, GuardStatus } from '../../../../shared/live-guard/status.ts'
import type { Words } from '../../../app/locale/words.ts'
import { clockTime } from '../../cards/index.ts'
import { ceilingStripText } from '../ceilingText.ts'
import type en from '../locale/en.ts'
import { propStripText } from '../propText.ts'

/**
 * **The guard's lines, from its status** — moved whole from `AlertStrip.tsx` (GUARD-BOX-1 C3, D-1140), so the strip and
 * the guard's now (`guardNow.ts`) say each line with one function. Pure: the status and the words in, the line out.
 * Nothing in them changed with the move — each says exactly what the strip said before it.
 */
type GuardWords = Words<typeof en>

/** The budget's figures as money — what the strip says while the balance shows. */
export const moneyIn = (currency: string) => (minor: number): string => `${formatMinor(minor)} ${currency}`

/**
 * **The budget's figures as percentages of the day's start balance** (G8, D-667) — what the strip says while the
 * balance is hidden: the operating numbers stay, the money that would tell the balance does not. Tenths of a percent,
 * integer arithmetic only, by the prop line's own rounding (`floatingTenths`: a loss rounded up in size). With no
 * start balance to measure by, a figure is «؟», never money.
 */
export function percentOfDayStart(guard: GuardStatus) {
  const basis = guard.state === 'watching' ? guard.balance_at_day_start_minor : null
  return (minor: number): string => {
    const tenths = basis === null ? null : floatingTenths(minor, basis)
    return tenths === null ? '?' : percentText(tenths)
  }
}

/** Signed tenths of a percent as the strip writes them: «2.3 %», «−0.4 %». */
export const percentText = (tenths: number): string => `${tenths < 0 ? '−' : ''}${tenthsText(tenths)} %`

/** «معامله n از max» (GREEN-2, Q2) — once he has set a most, and today's deals were read; full at the most. */
export function tradesLine(guard: GuardStatus, accountId: string, words: GuardWords): { line: ReactNode; full: boolean } | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId || guard.trades === null) return null
  const { n, max } = guard.trades
  return { line: words.guard.trades(String(n), String(max)), full: n >= max }
}

/** The prop firm's ceilings, as one line and its tooltip (PROP-2, D-676) — nothing while the guard watches another account. */
export function ceilingLine(guard: GuardStatus, accountId: string, words: GuardWords): { line: ReactNode; hint: string } | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId) return null
  const parts = ceilingStripText(guard.prop_drawdown, words)
  return parts === null ? null : { line: parts.map((part, index) => <span key={index}>{index > 0 ? ' · ' : ''}{part}</span>), hint: words.ceiling.strip.hint }
}

/** The prop firm's two limits, as one line and its tooltip (PROP-1, D-650) — nothing while the guard watches another account. */
export function propLine(guard: GuardStatus, accountId: string, words: GuardWords): { line: ReactNode; hint: string } | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId) return null
  const parts = propStripText(guard.prop, words)
  return parts === null ? null : { line: parts.map((part, index) => <span key={index}>{index > 0 ? ' · ' : ''}{part}</span>), hint: words.prop.strip.floatingHint }
}

/**
 * Whether an alert can reach his phone from this account — a second line, and only when it cannot: no recorder has
 * ever run for the login (expert advisors forbidden there), or the recorder has stopped answering.
 */
export function phoneLine(guard: GuardStatus, accountId: string, words: GuardWords): { reader: string; line: ReactNode } | null {
  if (guard.state !== 'watching' || guard.account_id !== accountId || guard.reader === 'answering') return null
  return { reader: guard.reader, line: guard.reader === 'never' ? words.guard.noRecorder : words.guard.recorderSilent }
}

/**
 * What the news and the price alerts can see right now (5L-D) — a line only when they cannot: no calendar from the
 * recorder, a calendar it stopped rewriting, or armed price alerts with no usable price. Never a silent "all clear".
 */
export function lookoutLines(guard: GuardStatus, accountId: string, words: GuardWords): { key: string; line: ReactNode }[] {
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
export function budgetLines(guard: GuardStatus, accountId: string, words: GuardWords, money: (minor: number) => string): ReactNode[] {
  if (guard.state !== 'watching' || guard.account_id !== accountId) return []
  const connectorOnly = guard.no_recorder.length > 0 ? [words.guard.connectorOnly(guard.no_recorder.join(', '))] : []
  const opening = guard.day_basis === 'opening' ? [words.guard.openingBasis] : [] // D-829: what the day is judged from, said
  return [...opening, ...(guard.budget === null ? [] : budgetParts(guard.budget, words, money)), ...connectorOnly]
}

/** The budget's sentences in the strip's order: §42's, «halved», the lock. The guard's now says each where it belongs. */
export function budgetParts(budget: BudgetStatus, words: GuardWords, money: (minor: number) => string): ReactNode[] {
  const said = budgetSentence(budget, words, money)
  const lock = lockLine(budget, words, money)
  return [...(said === null ? [] : [said]), ...(budget.budget_minor !== null && budget.halved ? [words.guard.budgetHalved] : []), ...(lock === null ? [] : [lock])]
}

/** §42's sentence: the budget, the risk used and what is left — or why the risk used is not known. Null with no budget set. */
export function budgetSentence(budget: BudgetStatus, words: GuardWords, money: (minor: number) => string): ReactNode {
  if (budget.budget_minor === null) return null
  return budget.used.state === 'known'
    ? words.guard.budget(money(budget.budget_minor), money(budget.used.used_minor), money(budget.budget_minor - budget.used.used_minor))
    : words.guard.budgetUnknown(money(budget.budget_minor), words.guard.unknown[budget.used.reason])
}

/** The profit lock's sentence — waiting at its trigger, or on with what the stops keep. Null with no lock set. */
export function lockLine(budget: BudgetStatus, words: GuardWords, money: (minor: number) => string): ReactNode {
  if (budget.lock === null) return null
  const { state, trigger_minor, level_minor, secured } = budget.lock
  if (state === 'waiting') return words.guard.lockWaiting(money(trigger_minor))
  return secured.state === 'known' ? words.guard.lockActive(money(secured.secured_minor), money(level_minor)) : words.guard.lockActiveUnknown(money(level_minor))
}

/** The one line about the guard itself; null when there is nothing to say (no guard runs in this process). */
export function guardLine(guard: GuardStatus, accountId: string, words: GuardWords): ReactNode {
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
function unpricedLine(unpriced: readonly string[], scaleDiffers: readonly string[], words: GuardWords): ReactNode {
  const notDefined = unpriced.filter((symbol) => !scaleDiffers.includes(symbol))
  return (
    <>
      {notDefined.length > 0 && <span data-guard-unpriced="not-defined">{words.guard.notDefined(notDefined.join(', '))}</span>}
      {notDefined.length > 0 && scaleDiffers.length > 0 && ' '}
      {scaleDiffers.length > 0 && <span data-guard-unpriced="scale-differs">{words.guard.scaleDiffers(scaleDiffers.join(', '))}</span>}
    </>
  )
}
