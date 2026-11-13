import { z } from 'zod'

import { MISTAKE_IDS } from '../mistakes/index.ts'
import { ChecklistItemIdSchema, SetupIdSchema } from './setup.ts'

/**
 * **How a `#trade` was taken: its setup, the setup's entry checklist, whether he followed his plan, and his mistakes**
 * (migration 0023, session 6). Every one is his decision and advisory — nothing here can refuse a save for being
 * unanswered, and **an absent answer is absent, never "no"**: a card the recorder writes holds none of them.
 *
 * Structured, never parsed from his note: the statistics will group by each.
 */

/**
 * **Which setup, by its id** — a shape, not a list. Until 0029 this was `z.enum` over a code registry; the setups are
 * now rows he edits (`schemas/setup.ts`, SET-1), and **a card must read whatever the list holds**: a row schema that
 * asked the list would make every read of the journal depend on it. That the id names a real setup is the table's
 * foreign key (`setup_is_one_of_the_setups`), said in words by `card-refusals.ts` before the write and by
 * `settings-before-0029.ts` before a restore.
 */
export { SetupIdSchema }
/** How its opening order was placed (0069, GREEN-4) — a broker fact beside the position behind it. */
export { OrderTypeSchema } from './order-type.ts'

export const ChecklistAnswerSchema = z.enum(['YES', 'NO'])
export type ChecklistAnswer = z.infer<typeof ChecklistAnswerSchema>

/** Item id → answer. An item he has not answered has no key. Which ids are legal is the card's setup's to say. */
export const ChecklistAnswersSchema = z
  .record(ChecklistItemIdSchema, ChecklistAnswerSchema)
  .refine((answers) => Object.keys(answers).length > 0, 'no answers is null, not an empty object')
export type ChecklistAnswers = z.infer<typeof ChecklistAnswersSchema>

export const PLAN_ADHERENCES = ['YES', 'PARTLY', 'NO'] as const
export const PlanAdherenceSchema = z.enum(PLAN_ADHERENCES)
export type PlanAdherence = z.infer<typeof PlanAdherenceSchema>

/** His mistakes on this trade: ids from `shared/mistakes`, each once, in the registry's order. Never empty — null is. */
export const MistakeTagsSchema = z
  .array(z.enum(MISTAKE_IDS))
  .min(1, 'no mistakes is null, not an empty list')
  .refine((tags) => tags.every((tag, index) => index === 0 || MISTAKE_IDS.indexOf(tag) > MISTAKE_IDS.indexOf(tags[index - 1] ?? tag)), {
    message: 'mistake tags are listed once each, in the registry order',
  })
export type MistakeTags = z.infer<typeof MistakeTagsSchema>

/** `POSITION:<n>` — the MetaTrader position a `#trade`'s opening deal opened (0023). Never an order or a deal. */
export const PositionTicketSchema = z.string().regex(/^POSITION:[1-9][0-9]{0,19}$/, 'expected POSITION:<n>')

/** A list of tags as the column holds it: sorted into the registry's order, duplicates dropped, none → null. */
export function mistakeTagsOf(tags: readonly string[]): MistakeTags | null {
  const ordered = MISTAKE_IDS.filter((id) => tags.includes(id))
  return ordered.length === 0 ? null : ordered
}

/** What an answer that belongs to no item of its setup is refused with — one sentence, wherever it is said. */
export const NO_SUCH_CHECKLIST_ITEM = 'this setup has no such checklist item'

/**
 * **A checklist answer belongs to the card's setup** — an answer to an item the setup does not have is refused, so a
 * card can never carry SP2L's answers under another setup's name. Empty while there are no answers.
 *
 * Pure, and given the setup's items: since 0029 they are rows, so this is no longer part of `CardSchema` (a row schema
 * may not read a table). It is asked at every write, by the repository (`card-refusals.ts`), and of every card of a
 * backup before a restore (`settings-before-0029.ts`) — the two places a card can come from.
 *
 * @returns the answered item ids the setup does not have.
 */
export function answersOutsideSetup(answers: ChecklistAnswers | null, items: readonly string[]): string[] {
  return answers === null ? [] : Object.keys(answers).filter((item) => !items.includes(item))
}
