import { missingOf } from '../../../shared/after-result/answers.ts'
import type { AfterResultFact, AfterResultQuestion } from '../../../shared/schemas/after-result.ts'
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

/** Answers written in this dialog, by result — so the next question shows at once, before the read that brings them. */
export type Written = ReadonlyMap<string, ReadonlySet<AfterResultQuestion>>

export function withWritten(written: Written, resultId: string, question: AfterResultQuestion): Written {
  return new Map([...written, [resultId, new Set([...(written.get(resultId) ?? []), question])]])
}

/** What a result asks in this dialog: what is missing, less what was just written. A result gone from the read asks nothing. */
export function stillMissing(fact: AfterResultFact | undefined, written: Written): AfterResultQuestion[] {
  if (fact === undefined) return []
  const done = written.get(fact.result_card_id)
  return missingOf(fact).filter((question) => done?.has(question) !== true)
}

const askedOf = (fact: AfterResultFact): AfterResultQuestion[] => ['mood', 'adherence', ...(fact.trigger_asked ? ['trigger' as const] : [])]

/** The screen on show: the result, its question, and the two counters. Null: nothing left — the dialog closes. */
export interface Screen {
  readonly fact: AfterResultFact
  readonly question: AfterResultQuestion
  readonly result: number
  readonly results: number
  readonly step: number
  readonly steps: number
}

export function screenOf(seen: readonly AfterResultFact[], fresh: readonly AfterResultFact[], written: Written): Screen | null {
  for (const [index, shown] of seen.entries()) {
    const fact = fresh.find((one) => one.result_card_id === shown.result_card_id)
    const [question, ...rest] = stillMissing(fact, written)
    if (fact === undefined || question === undefined) continue
    const steps = askedOf(fact).length
    return { fact, question, result: index + 1, results: seen.length, step: steps - rest.length, steps }
  }
  return null
}

/** **What the warning names**: the questions this result leaves, and how many later results still ask something. */
export function unansweredOf(seen: readonly AfterResultFact[], fresh: readonly AfterResultFact[], written: Written): { questions: AfterResultQuestion[]; more: number } {
  const open = seen.map((shown) => stillMissing(fresh.find((one) => one.result_card_id === shown.result_card_id), written)).filter((missing) => missing.length > 0)
  return { questions: open[0] ?? [], more: Math.max(0, open.length - 1) }
}

/** The key's answer index (0-based) among `count`, typed as a character or a physical key (a Farsi layout types other digits). */
export function choiceOfKey(pressed: { readonly key: string; readonly code?: string }, count: number): number | null {
  const digit = /^[1-9]$/.test(pressed.key) ? Number(pressed.key) : /^(?:Digit|Numpad)([1-9])$/.exec(pressed.code ?? '')?.[1]
  const index = digit === undefined ? Number.NaN : Number(digit) - 1
  return Number.isInteger(index) && index >= 0 && index < count ? index : null
}
