import { missingOf } from '../../../shared/after-result/answers.ts'
import { AFTER_RESULT_QUESTIONS, type AfterResultFact, type AfterResultLeg, type AfterResultQuestion } from '../../../shared/schemas/after-result.ts'
import { MOODS } from '../../../shared/schemas/day-mood.ts'
import { ENTRY_TRIGGERS } from '../../../shared/schemas/entry-trigger.ts'
import { PLAN_ADHERENCES } from '../../../shared/schemas/trade-review.ts'

/**
 * **The dialog after a result, its decisions pure** (HOUG-1 items 1 + 6; the owner's Q1 and Q2 of 2026-11-19, D-1024) —
 * the components draw what these say, so every rule is a case in `flow.test.ts`: opens by itself only over nothing (never
 * over another dialog) and never for a result he set aside; several results in turn, oldest first and the newest last;
 * each asks only what is missing, one question per screen (P4); the warning names what closing leaves unanswered.
 */

/** Each question's answers, in the order of their keys (1, 2, 3 …). */
export const CHOICES = { mood: MOODS, adherence: PLAN_ADHERENCES, trigger: ENTRY_TRIGGERS } as const

/** What the dialog is opened over: by itself, today's pending he did not set aside; or the results he pressed. */
export type Ask = { readonly mode: 'auto' } | { readonly mode: 'over'; readonly ids: readonly string[] }

export function queueOf(pending: readonly AfterResultFact[], setAside: ReadonlySet<string>, ask: Ask): AfterResultFact[] {
  return ask.mode === 'auto' ? pending.filter((fact) => !setAside.has(fact.result_card_id)) : pending.filter((fact) => ask.ids.includes(fact.result_card_id))
}

/**
 * **Whether it opens by itself now** — something pending he did not set aside, nothing else open (the send, the plan
 * form, the calculator: it waits for them, his Q1), and not pinned off (the e2e harness).
 */
export function opensByItself(facts: { readonly pending: readonly AfterResultFact[]; readonly setAside: ReadonlySet<string>; readonly busy: boolean; readonly pinned: boolean }): boolean {
  return !facts.busy && !facts.pinned && queueOf(facts.pending, facts.setAside, { mode: 'auto' }).length > 0
}

/** The results the open dialog has shown or will show, in turn: what it opened over, then what arrived since — newest last. */
export function withArrivals(seen: readonly AfterResultFact[], queue: readonly AfterResultFact[]): AfterResultFact[] {
  const known = new Set(seen.map((fact) => fact.result_card_id))
  return [...seen, ...queue.filter((fact) => !known.has(fact.result_card_id))]
}

/** Answers written in this dialog, by TRADE (every leg) — so the next question shows at once, before the read brings them. */
export type Written = ReadonlyMap<string, ReadonlySet<AfterResultQuestion>>

export function withWritten(written: Written, tradeIds: readonly string[], question: AfterResultQuestion): Written {
  const next = new Map(written)
  for (const id of tradeIds) next.set(id, new Set([...(written.get(id) ?? []), question]))
  return next
}

/** **One trade the dialog asks about** — a leg of a closing result (UX-12 item 8, D-1094: every leg takes the answer). */
export interface AskedTrade {
  readonly fact: AfterResultFact
  readonly leg: AfterResultLeg
}

const done = (written: Written, trade: AskedTrade, question: AfterResultQuestion): boolean => written.get(trade.leg.trade_card_id)?.has(question) === true

/** Whether this trade still waits for this question: the mood is the day's, «طبق پلن؟» and the trigger its own. */
function waits(trade: AskedTrade, question: AfterResultQuestion, written: Written): boolean {
  if (done(written, trade, question)) return false
  if (question === 'mood') return trade.fact.mood === null
  if (question === 'adherence') return trade.leg.adherence === null
  return trade.fact.trigger_asked && trade.leg.trigger === null
}

const tradesOf = (fact: AfterResultFact): AskedTrade[] => fact.legs.map((leg) => ({ fact, leg }))

/** What a result asks in this dialog: what is missing on any of its legs, less what was just written. Gone from the read: nothing. */
export function stillMissing(fact: AfterResultFact | undefined, written: Written): AfterResultQuestion[] {
  if (fact === undefined) return []
  return missingOf(fact).filter((question) => tradesOf(fact).some((trade) => waits(trade, question, written)))
}

/**
 * **The trades one set of questions is for** (UX-12 item 8, his note #N-86QQX item 12; the owner's ruling of 2026-11-23
 * 14:51; D-1094). Trades of one pyramid are one result already (`closingPositions`); results of ONE PLAN that are in the
 * dialog's queue together are one unit too — trades that close together have the same answers, and a second asking is
 * never wanted. Different plans, or none, stay apart, as before. «جدا پاسخ می‌دهم» (`split`, by the unit's key) gives each
 * of its trades a unit of its own. In the order the dialog first showed them.
 */
export interface Unit {
  readonly key: string
  readonly facts: readonly AfterResultFact[]
  readonly trades: readonly AskedTrade[]
}

const unitKeyOf = (fact: AfterResultFact): string => (fact.plan_card_id === null ? `result:${fact.result_card_id}` : `plan:${fact.plan_card_id}`)

export function unitsOf(seen: readonly AfterResultFact[], fresh: readonly AfterResultFact[], split: ReadonlySet<string>): Unit[] {
  const grouped = new Map<string, AfterResultFact[]>()
  for (const shown of seen) {
    const fact = fresh.find((one) => one.result_card_id === shown.result_card_id)
    if (fact === undefined) continue
    const key = unitKeyOf(fact)
    grouped.set(key, [...(grouped.get(key) ?? []), fact])
  }
  return [...grouped].flatMap(([key, facts]): Unit[] => {
    const trades = facts.flatMap(tradesOf)
    if (!split.has(key)) return [{ key, facts, trades }]
    return trades.map((trade) => ({ key: `${key}|${trade.leg.trade_card_id}`, facts: [trade.fact], trades: [trade] }))
  })
}

/** A unit's open questions, in the dialog's order: each while any of its trades waits for it. */
function openOf(unit: Unit, written: Written): AfterResultQuestion[] {
  return AFTER_RESULT_QUESTIONS.filter((question) => unit.trades.some((trade) => waits(trade, question, written)))
}

const askedOf = (unit: Unit): AfterResultQuestion[] => ['mood', 'adherence', ...(unit.facts.some((fact) => fact.trigger_asked) ? ['trigger' as const] : [])]

/** The screen on show: the unit, its question, the trades the answer goes to, and the two counters. Null: nothing left. */
export interface Screen {
  readonly unit: Unit
  /** The first result of the unit — the title's time, side and symbol. */
  readonly fact: AfterResultFact
  readonly question: AfterResultQuestion
  /** Every trade of the unit still waiting for this question — marked answered once the write is done. */
  readonly targets: readonly string[]
  /**
   * **What the write names**: every trade of the unit the question is asked of — answered or not, in the unit's order,
   * leg 1 of its first result first. The server fills the blanks only (first answer stands), and judges the list as ONE
   * group — which only the whole unit always is: a later leg and another result of the plan are joined through leg 1.
   */
  readonly request: readonly string[]
  readonly result: number
  readonly results: number
  readonly step: number
  readonly steps: number
}

const NO_SPLIT: ReadonlySet<string> = new Set()

export function screenOf(seen: readonly AfterResultFact[], fresh: readonly AfterResultFact[], written: Written, split: ReadonlySet<string> = NO_SPLIT): Screen | null {
  const units = unitsOf(seen, fresh, split)
  for (const [index, unit] of units.entries()) {
    const [question, ...rest] = openOf(unit, written)
    const fact = unit.facts[0]
    if (question === undefined || fact === undefined) continue
    const targets = unit.trades.filter((trade) => waits(trade, question, written)).map((trade) => trade.leg.trade_card_id)
    const request = unit.trades.filter((trade) => question !== 'trigger' || trade.fact.trigger_asked).map((trade) => trade.leg.trade_card_id)
    const steps = askedOf(unit).length
    return { unit, fact, question, targets, request, result: index + 1, results: units.length, step: steps - rest.length, steps }
  }
  return null
}

/** **What the warning names**: the questions this unit leaves, and how many later units still ask something. */
export function unansweredOf(seen: readonly AfterResultFact[], fresh: readonly AfterResultFact[], written: Written, split: ReadonlySet<string> = NO_SPLIT): { questions: AfterResultQuestion[]; more: number } {
  const open = unitsOf(seen, fresh, split).map((unit) => openOf(unit, written)).filter((missing) => missing.length > 0)
  return { questions: open[0] ?? [], more: Math.max(0, open.length - 1) }
}

/** The key's answer index (0-based) among `count`, typed as a character or a physical key (a Farsi layout types other digits). */
export function choiceOfKey(pressed: { readonly key: string; readonly code?: string }, count: number): number | null {
  const digit = /^[1-9]$/.test(pressed.key) ? Number(pressed.key) : /^(?:Digit|Numpad)([1-9])$/.exec(pressed.code ?? '')?.[1]
  const index = digit === undefined ? Number.NaN : Number(digit) - 1
  return Number.isInteger(index) && index >= 0 && index < count ? index : null
}
