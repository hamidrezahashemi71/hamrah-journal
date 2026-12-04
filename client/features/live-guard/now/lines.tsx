import type { ReactNode } from 'react'

import { formatMinor } from '../../../../shared/money.ts'
import { floatingTenths, tenthsOfPercentUp, tenthsText } from '../../../../shared/live-guard/prop.ts'
import type { BudgetStatus, GuardStatus } from '../../../../shared/live-guard/status.ts'
import type { Words } from '../../../app/locale/words.ts'
import { clockTime } from '../../cards/index.ts'
import type en from '../locale/en.ts'
import { propStripText } from '../propText.ts'

/**
 * **The guard's lines, from its status** — moved whole from `AlertStrip.tsx` (GUARD-BOX-1 C3, D-1140); since C4 (D-1141)
 * the guard's now (`guardNow.ts`) is their one caller, and the strip's own rows they fed are gone (the budget's, the
 * trades', the ceilings' — now the box's measures). Pure: the status and the words in, the line out.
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

/**
 * **A figure that must never read smaller than it is, as a percentage of the day's start, rounded UP** (A6, D-1141) —
 * hidden, the level the profit lock's stops must keep: 1,249.00 of 100,000.00 is «1.3 %», not «1.2 %», so a stop keeping
 * 1.21 % never reads as keeping all of it. What is left and the budget keep `floatingTenths`' rounding (a positive amount
 * down — less left, a smaller ceiling — both against him).
 */
export function roundedUpOfDayStart(guard: GuardStatus) {
  const basis = guard.state === 'watching' ? guard.balance_at_day_start_minor : null
  return (minor: number): string => {
    const tenths = basis === null ? null : tenthsOfPercentUp(minor, basis)
    return tenths === null ? '?' : percentText(tenths)
  }
}

/** Signed tenths of a percent as the strip writes them: «2.3 %», «−0.4 %». */
export const percentText = (tenths: number): string => `${tenths < 0 ? '−' : ''}${tenthsText(tenths)} %`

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

/** §42's sentence: the budget, the risk used and what is left — or why the risk used is not known. Null with no budget set. */
export function budgetSentence(budget: BudgetStatus, words: GuardWords, money: (minor: number) => string): ReactNode {
  if (budget.budget_minor === null) return null
  return budget.used.state === 'known'
    ? words.guard.budget(money(budget.budget_minor), money(budget.used.used_minor), money(budget.budget_minor - budget.used.used_minor))
    : words.guard.budgetUnknown(money(budget.budget_minor), words.guard.unknown[budget.used.reason])
}

/**
 * **The budget in tenths of the day's start, with the balance hidden** (A6, D-1141; data-integrity-reviewer's C4 note 4):
 * the budget rounded DOWN, the risk used rounded UP, and what is left their difference — so the three add up, and each is
 * against him. Null with no start balance to measure by; `used` null while the risk used is not known.
 */
export function budgetTenths(budgetMinor: number, usedMinor: number | null, sod: number | null): { limit: number; used: number | null } | null {
  const limit = sod === null ? null : floatingTenths(budgetMinor, sod)
  if (limit === null || sod === null) return null
  return { limit, used: usedMinor === null ? null : tenthsOfPercentUp(usedMinor, sod) }
}

/** §42's sentence with the balance hidden: `budgetTenths`' three figures — the same the risk line prints. */
export function budgetSentenceOfDayStart(budget: BudgetStatus, words: GuardWords, sod: number | null): ReactNode {
  if (budget.budget_minor === null) return null
  const tenths = budgetTenths(budget.budget_minor, budget.used.state === 'known' ? budget.used.used_minor : null, sod)
  const limit = tenths === null ? '?' : percentText(tenths.limit)
  if (budget.used.state !== 'known') return words.guard.budgetUnknown(limit, words.guard.unknown[budget.used.reason])
  const used = tenths === null ? null : tenths.used
  return tenths === null || used === null ? words.guard.budget(limit, '?', '?') : words.guard.budget(limit, percentText(used), percentText(tenths.limit - used))
}

/**
 * The profit lock's sentence — waiting at its trigger, or on with what the stops keep. Null with no lock set. `need` writes
 * what the stops MUST keep: hidden, rounded up (`roundedUpOfDayStart`), so a shortfall never reads as met (A6).
 */
export function lockLine(budget: BudgetStatus, words: GuardWords, money: (minor: number) => string, need: (minor: number) => string = money): ReactNode {
  if (budget.lock === null) return null
  const { state, trigger_minor, level_minor, secured } = budget.lock
  if (state === 'waiting') return words.guard.lockWaiting(money(trigger_minor))
  return secured.state === 'known' ? words.guard.lockActive(money(secured.secured_minor), need(level_minor)) : words.guard.lockActiveUnknown(need(level_minor))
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
