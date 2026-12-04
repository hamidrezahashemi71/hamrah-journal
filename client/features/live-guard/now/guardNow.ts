import type { ReactNode } from 'react'

import { formatMinor } from '../../../../shared/money.ts'
import { bpText, tenthsOfPercentUp, tenthsText } from '../../../../shared/live-guard/prop.ts'
import type { Ceiling } from '../../../../shared/live-guard/prop-drawdown.ts'
import type { GuardStatus } from '../../../../shared/live-guard/status.ts'
import type { AlertEvent } from '../../../../shared/schemas/alert-event.ts'
import type { DayRulesToday, Mood } from '../../../../shared/schemas/day-mood.ts'
import { sentence } from '../../../app/locale/isolate.ts'
import type { Words } from '../../../app/locale/words.ts'
import { clockTime } from '../../cards/index.ts'
import type en from '../locale/en.ts'
import { dayStopOf, limitReachedToday } from './dayStop.ts'
import { budgetSentence, budgetSentenceOfDayStart, budgetTenths, guardLine, lockLine, lookoutLines, moneyIn, percentOfDayStart, percentText, phoneLine, propLine, roundedUpOfDayStart } from './lines.tsx'
import { leftShareOfBudget, riskStateOf, shareState, type RiskState } from './riskState.ts'

/**
 * **The guard's now, as data — pure** (GUARD-BOX-1 §3.3, D-1140): one view model for the three hosts of `GuardNow` (the
 * side box, the faint line's disclosure, its tooltip), so each says the same thing. Nothing judges here: the stop is the
 * server's own facts (`dayStop.ts`), every measure the guard's own figure — this only says where each figure stands.
 */
type GuardWords = Words<typeof en>
type Watching = Extract<GuardStatus, { state: 'watching' }>

export interface GuardNowInput {
  /** Today's guard status — null on a past day, or while the read is on its way. */
  readonly status: GuardStatus | null
  readonly accountId: string
  readonly currency: string
  /** G8's veil — REQUIRED (A6): every host passes `useBalanceVeil(accountId).veiled(today)`; hidden, no figure is money. */
  readonly veiled: boolean
  readonly rules: DayRulesToday | null
  /** The day's alert rows, for R1's fact. */
  readonly alerts: readonly AlertEvent[]
  /** PAUSE-1's own state line («مکث تا 14:30 بروکر», `usePauseLine`) — null with no pause in force. */
  readonly pause: string | null
  /** TERM-1: no instrument to sample the clock — said by the line above the strip's rows, not by the guard's sentence. */
  readonly noInstrument: boolean
  /** Other features' lines, worked out by the host through their doors — the shapes `StripRows` has always taken. */
  readonly condition: { readonly condition: string; readonly line: string } | null
  readonly survive: { readonly line: readonly ReactNode[]; readonly state: string; readonly hint: string } | null
  readonly ruleFindings: string | null
}

/** The day stopped, with what its words name (§6 rows 14–16). */
export type Stop =
  | { readonly reason: 'DAY_END' }
  | { readonly reason: 'R29'; readonly mood: Mood }
  | { readonly reason: 'R6'; readonly n: number; readonly max: number }

/** "Cannot be told" is a warning, never calm (§1.6). */
export type MeasureState = RiskState | 'unknown'

/**
 * One of the four emphasised lines — present only when it applies; **set but not read is `unknown`, never absent**
 * (data-integrity-reviewer A3). `figure` null is «؟»; `limit` is «از»'s side, the currency's code at its end when money.
 */
export interface Measure {
  readonly key: 'left' | 'trades' | 'daily' | 'total'
  readonly state: MeasureState
  readonly figure: string | null
  readonly limit: string | null
}

/** The folded rail's figure: none (the drawing alone), «؟», or the share of today's budget left in its state. */
export type Rail = { readonly shows: 'none' } | { readonly shows: 'unknown' } | { readonly shows: 'share'; readonly share: number; readonly state: RiskState }

/** A share of the budget as written: «75 %» on the faint line, «75%» on the 32-px rail; over the budget «−20 %». */
export const shareText = (share: number, gap = ' '): string => `${share < 0 ? '−' : ''}${String(Math.abs(share))}${gap}%`

/** The guard in two words, for the faint line (§6 rows 18–23). */
export type GuardWord = { readonly key: 'watching'; readonly at: string } | { readonly key: 'starting' | 'notRunning' | 'waiting' | 'idle' | 'otherAccount' }

/** A small line: its words, the marker the specs read it by (`[name, value]`, '' for a bare one), and its tooltip. */
export interface SmallLine {
  readonly key: string
  readonly line: ReactNode
  readonly marker: readonly [string, string] | null
  readonly hint: string | null
}

export interface GuardNow {
  readonly stop: Stop | null
  readonly pause: string | null
  /** R1's fact (a 100 % row of this broker day) — said, never read as a stop. */
  readonly limitReached: boolean
  /** The guard's one sentence (§40) and its state; null when there is nothing to say. */
  readonly status: { readonly state: string; readonly line: ReactNode } | null
  readonly word: GuardWord | null
  /** In this order: the risk left, the trades, the daily drawdown, the total. */
  readonly measures: readonly Measure[]
  /** §42's sentence — the risk line's tooltip. Null with no budget set or nothing read. */
  readonly riskSentence: ReactNode
  readonly small: readonly SmallLine[]
  readonly rail: Rail
}

export function guardNowOf(input: GuardNowInput, words: GuardWords): GuardNow {
  const { status, accountId, rules } = input
  const stop = stopOf(rules, status, accountId)
  const mine = status !== null && status.state === 'watching' && status.account_id === accountId ? status : null
  const money = mine !== null && input.veiled ? percentOfDayStart(mine) : moneyIn(input.currency)
  const need = mine !== null && input.veiled ? roundedUpOfDayStart(mine) : money // A6: hidden, what the stops must keep rounded up
  const line = status === null || (input.noInstrument && status.state === 'clock') ? null : guardLine(status, accountId, words)
  return {
    stop,
    pause: input.pause,
    limitReached: limitReachedToday({ alerts: input.alerts, status, accountId }),
    status: status === null || line === null ? null : { state: status.state, line },
    word: wordOf(status, accountId),
    measures: mine === null ? [] : measuresOf(mine, input, stop !== null),
    riskSentence: mine?.budget == null ? null
      : input.veiled ? budgetSentenceOfDayStart(mine.budget, words, mine.balance_at_day_start_minor) : budgetSentence(mine.budget, words, money),
    small: smallLines(input, mine, words, money, need),
    rail: railOf(mine, stop !== null),
  }
}

function stopOf(rules: DayRulesToday | null, status: GuardStatus | null, accountId: string): Stop | null {
  const stop = dayStopOf({ rules, status, accountId })
  if (stop === 'R29' && rules?.gate != null) return { reason: 'R29', mood: rules.gate.mood }
  if (stop === 'R6' && status?.state === 'watching' && status.trades !== null) return { reason: 'R6', ...status.trades }
  return stop === 'DAY_END' ? { reason: 'DAY_END' } : null
}

/** The guard in two words — the faint line's, and «آخرین خواندن از متاتریدر»'s while it reads no account of his (D-1143). */
export function wordOf(status: GuardStatus | null, accountId: string): GuardWord | null {
  if (status === null || status.state === 'off') return null
  if (status.state === 'watching') return status.account_id === accountId ? { key: 'watching', at: clockTime(status.at) } : { key: 'otherAccount' }
  if (status.state === 'starting') return { key: 'starting' }
  if (status.state === 'unbound') return { key: 'idle' }
  if (status.state === 'clock' || (status.state === 'absent' && status.reason === 'terminal')) return { key: 'waiting' }
  return { key: 'notRunning' }
}

const unknown = (key: Measure['key'], limit: string | null): Measure => ({ key, state: 'unknown', figure: null, limit })
const stateOr = (state: RiskState | null): MeasureState => state ?? 'unknown'

function measuresOf(status: Watching, input: GuardNowInput, stopped: boolean): Measure[] {
  const risk = riskMeasure(status, input)
  const drawdown = status.prop_drawdown ?? null
  return [
    // A stopped day puts the risk at the edge (§1.6, D-1141's stated exception to A5) — never a risk that cannot be told.
    ...(risk === null ? [] : [stopped && risk.state !== 'unknown' ? { ...risk, state: 'edge' as const } : risk]),
    ...(status.trades !== null
      ? [{ key: 'trades' as const, state: stateOr(riskStateOf(status.trades.n, status.trades.max)), figure: String(status.trades.n), limit: String(status.trades.max) }]
      : status.unavailable.includes('R6') ? [unknown('trades', null)] : []),
    ...(drawdown !== null && drawdown.daily !== null
      ? [ceilingMeasure('daily', drawdown.daily.ceiling, drawdown.daily.limit_bp)]
      : status.unavailable.includes('R30') ? [unknown('daily', null)] : []),
    ...(drawdown !== null && drawdown.total !== null
      ? [ceilingMeasure('total', drawdown.total, drawdown.total.limit_bp)]
      : status.unavailable.includes('R31') ? [unknown('total', null)] : []),
  ]
}

/**
 * The risk left: money once, its code at the end («225.00» of «300.00 USD»); hidden, tenths of the day's start by
 * `budgetTenths` — the budget down, the risk used up, what is left their difference, so the line and §42's sentence under
 * it add up and each is against him. Its state from the printed figures.
 */
function riskMeasure(status: Watching, input: GuardNowInput): Measure | null {
  const budget = status.budget
  if (budget === null || budget.budget_minor === null) return status.unavailable.includes('R9') ? unknown('left', null) : null
  const limitMinor = budget.budget_minor
  if (!input.veiled) {
    const limit = `${formatMinor(limitMinor)} ${input.currency}`
    if (budget.used.state !== 'known') return unknown('left', limit)
    const used = budget.used.used_minor
    return { key: 'left', state: stateOr(riskStateOf(used, limitMinor)), figure: formatMinor(limitMinor - used), limit }
  }
  const tenths = budgetTenths(limitMinor, budget.used.state === 'known' ? budget.used.used_minor : null, status.balance_at_day_start_minor)
  if (tenths === null) return unknown('left', null)
  const limit = percentText(tenths.limit)
  if (tenths.used === null) return unknown('left', limit)
  return { key: 'left', state: stateOr(riskStateOf(tenths.used, tenths.limit)), figure: percentText(tenths.limit - tenths.used), limit }
}

/** A prop ceiling: its drawdown in tenths of its own base, rounded up (as the strip says it); the limit as he typed it. */
function ceilingMeasure(key: 'daily' | 'total', ceiling: Ceiling | null, limitBp: number): Measure {
  const limit = `${bpText(limitBp)} %`
  const tenths = ceiling === null ? null : tenthsOfPercentUp(ceiling.used_minor, ceiling.base_minor)
  if (tenths === null) return unknown(key, limit)
  return { key, state: stateOr(riskStateOf(tenths * 10, limitBp)), figure: `${tenthsText(tenths)} %`, limit }
}

function railOf(status: Watching | null, stopped: boolean): Rail {
  if (status === null) return { shows: 'none' }
  const budget = status.budget
  if (budget === null) return status.unavailable.includes('R9') ? { shows: 'unknown' } : { shows: 'none' }
  if (budget.budget_minor === null) return { shows: 'none' }
  const share = leftShareOfBudget(budget)
  return share === null ? { shows: 'unknown' } : { shows: 'share', share, state: stopped ? 'edge' : shareState(share) }
}

/** §2.2's small lines, in its order: the prop limits, the lock, tomorrow, halved, the basis, no recorder, phone, lookouts, the plan rule, the findings. */
function smallLines(input: GuardNowInput, status: Watching | null, words: GuardWords, money: (minor: number) => string, need: (minor: number) => string): SmallLine[] {
  const lines: SmallLine[] = []
  const add = (key: string, line: ReactNode, marker: readonly [string, string] | null = null, hint: string | null = null): void => {
    if (line !== null && line !== undefined) lines.push({ key, line, marker, hint })
  }
  if (status !== null) {
    const prop = propLine(status, input.accountId, words)
    if (prop !== null) add('prop', prop.line, ['data-prop', ''], prop.hint)
    if (status.budget !== null) add('lock', lockLine(status.budget, words, money, need))
  }
  if (input.survive !== null) add('survive', sentence(...input.survive.line), ['data-survive', input.survive.state], input.survive.hint)
  if (status !== null) {
    if (status.budget !== null && status.budget.budget_minor !== null && status.budget.halved) add('halved', words.guard.budgetHalved)
    if (status.day_basis === 'opening') add('opening', words.guard.openingBasis)
    if (status.no_recorder.length > 0) add('connector-only', words.guard.connectorOnly(status.no_recorder.join(', ')))
    const phone = phoneLine(status, input.accountId, words)
    if (phone !== null) add('phone', phone.line, ['data-phone', phone.reader])
    for (const { key, line } of lookoutLines(status, input.accountId, words)) add(key, line, ['data-lookout', key])
  }
  if (input.condition !== null) add('condition', input.condition.line, ['data-plan-condition', input.condition.condition])
  if (input.ruleFindings !== null) add('rules', input.ruleFindings, ['data-rule-findings', ''])
  return lines
}
