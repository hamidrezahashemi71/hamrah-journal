import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'

/**
 * **Holden's five context questions, asked once after a #trade opens** (SMB7-B, the owner's SMB7 ruling 5b, D-935) —
 * `reviews/MENTOR_NOTES_SMB_7mistakes.md` Q1–Q5, worded so that «بله» is always the healthy side (his plan-mode ruling
 * R2, 2026-11-04): a fresh move, volume expanding, institutions coming in, a catalyst behind it, strength not
 * exhaustion. The order is the screens' and the card line's.
 *
 * **A question's meaning is frozen with its answers.** Rewording one so that an old «بله» would mean something else
 * needs a column (or a migration) of its own — never a new word over an old answer (D-935).
 */
export const CONTEXT_QUESTIONS = ['fresh_move', 'volume', 'institutions', 'catalyst', 'strength'] as const
export type ContextQuestion = (typeof CONTEXT_QUESTIONS)[number]

/** His three answers — «بله» / «خیر» / «نمی‌دانم», the brief's. «نمی‌دانم» is an answer, stored as one. */
export const CONTEXT_ANSWERS = ['YES', 'NO', 'UNKNOWN'] as const
export type ContextAnswer = (typeof CONTEXT_ANSWERS)[number]

/** And SKIPPED: a question he passed over with «رد کردن» — stored as such, never recast as an answer or as null. */
export const CONTEXT_VALUES = [...CONTEXT_ANSWERS, 'SKIPPED'] as const
export type ContextValue = (typeof CONTEXT_VALUES)[number]

const ValueSchema = z.enum(CONTEXT_VALUES)

const ANSWERS_SHAPE = {
  fresh_move: ValueSchema,
  volume: ValueSchema,
  institutions: ValueSchema,
  catalyst: ValueSchema,
  strength: ValueSchema,
} satisfies Record<ContextQuestion, typeof ValueSchema>

export type ContextAnswers = Readonly<Record<ContextQuestion, ContextValue>>

/**
 * **«رد کردن» skips the rest, as a whole** — so SKIPPED is a suffix: a skip at the third question keeps the first two
 * and skips three; a skip from the offer skips all five. A SKIPPED followed by an answer is no shape the flow makes.
 * Held here and nowhere in the DDL (scope-warden), so the route and a restore refuse the same thing.
 */
export function skippedIsTheRest(answers: ContextAnswers): boolean {
  const values = CONTEXT_QUESTIONS.map((question) => answers[question])
  const first = values.indexOf('SKIPPED')
  return first === -1 || values.slice(first).every((value) => value === 'SKIPPED')
}

const SKIP_MESSAGE = 'a skip skips the rest: no answer may follow a skipped question'

/** What the flow sends: the five, nothing else. */
export const ContextAnswersSchema = z.strictObject(ANSWERS_SHAPE).refine(skippedIsTheRest, { message: SKIP_MESSAGE })

/** **A row of `trade_context_answers`** (0060) — the five on the trade, written once, with the moment they were. */
export const TradeContextRowSchema = z.strictObject({
  card_id: IdSchema,
  account_id: IdSchema,
  ...ANSWERS_SHAPE,
  answered_at: IsoInstantSchema,
}).refine(skippedIsTheRest, { message: SKIP_MESSAGE })
export type TradeContextRow = z.infer<typeof TradeContextRowSchema>

/** Every value SKIPPED — «رد کردن» from the offer, before the first question. */
export const ALL_SKIPPED: ContextAnswers = Object.freeze({ fresh_move: 'SKIPPED', volume: 'SKIPPED', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED' })

/** The five of a row, in the questions' order. */
export function answersOf(row: ContextAnswers): ContextAnswers {
  return { fresh_move: row.fresh_move, volume: row.volume, institutions: row.institutions, catalyst: row.catalyst, strength: row.strength }
}
