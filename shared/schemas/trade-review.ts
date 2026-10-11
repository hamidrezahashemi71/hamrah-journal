import { z } from 'zod'

import { MISTAKE_IDS } from '../mistakes/index.ts'
import { checklistOf, SETUP_IDS } from '../setups/index.ts'

/**
 * **How a `#trade` was taken: its setup, the setup's entry checklist, whether he followed his plan, and his mistakes**
 * (migration 0023, session 6). Every one is his decision and advisory — nothing here can refuse a save for being
 * unanswered, and **an absent answer is absent, never "no"**: a card the recorder writes holds none of them.
 *
 * Structured, never parsed from his note: the statistics will group by each.
 */

/** A setup with its version, from `shared/setups` — the list is the registry's, so a new one needs no migration. */
export const SetupIdSchema = z.enum(SETUP_IDS)

export const ChecklistAnswerSchema = z.enum(['YES', 'NO'])
export type ChecklistAnswer = z.infer<typeof ChecklistAnswerSchema>

/** Item id → answer. An item he has not answered has no key. Which ids are legal is the card's setup's to say. */
export const ChecklistAnswersSchema = z
  .record(z.string().regex(/^[0-9a-z]{1,8}$/), ChecklistAnswerSchema)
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

/**
 * **A checklist answer belongs to the card's setup** — an answer to an item the setup does not have is refused, so a
 * card can never carry SP2L's answers under another setup's name. Skipped while there are no answers.
 */
export function assertAnswersBelongToSetup(row: { setup_id: string | null; checklist_answers: ChecklistAnswers | null }, ctx: z.RefinementCtx): void {
  if (row.checklist_answers === null) return
  const items = checklistOf(row.setup_id)
  for (const item of Object.keys(row.checklist_answers)) {
    if (items.includes(item)) continue
    ctx.addIssue({ code: 'custom', path: ['checklist_answers', item], message: 'this setup has no such checklist item' })
  }
}
