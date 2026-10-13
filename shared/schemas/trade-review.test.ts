import { describe, expect, it } from 'vitest'

import { SETUPS_BEFORE_0029 } from '../settings-before-0029.ts'
import { checklistOf, effectiveSetup, getSetup, hasOwnExitPlan, NO_SETUP_ID, pickableSetups, setupTitle } from '../setups/index.ts'
import { CreateCardInputSchema, UpdateCardInputSchema } from './card-input.ts'
import { CardSchema } from './card.ts'
import { SetupSchema, type Setup } from './setup.ts'
import { answersOutsideSetup, mistakeTagsOf } from './trade-review.ts'

/**
 * **How a trade was taken, as the row and the request hold it** (migration 0023, session 6) — and the setups the
 * answers are read against.
 *
 * **Rewritten in SET-1 (0029), nothing weakened.** The setups were a code registry and are now rows, so every read
 * here is given the list — the two rows 0029 seeds, which are the registry's two entries under the same ids. Two rules
 * left `CardSchema` because a row schema may not read a table, and each is held where it went:
 *   - "an answer belongs to its setup's checklist" is `answersOutsideSetup`, below, and is refused at the write by
 *     `card-refusals.ts` (`settings.integration.test.ts`) and before a restore (`trade-review-restore…`);
 *   - "the setup is one the list holds" is the table's foreign key (`migrate-settings-tables…`), and the same two.
 *
 * Red-proofs, each run against this file alone: `answersOutsideSetup` answering none for an item the setup lacks; an
 * empty answers object accepted (blank must be null, one way); `setup_id` allowed on a kind that is not a trade;
 * `mt5_position_ticket` accepted by the patch; `pickableSetups` dropping the card's own retired setup; "no setup"
 * allowed a checklist by `SetupSchema` — each turned a case below red.
 */
const SETUPS = SETUPS_BEFORE_0029
const trade = {
  id: '0f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', account_id: '11112f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', day: '2026-10-11', kind: 'TRADE',
  occurred_at: '2026-10-11T17:30:00+03:30', timeframe: 'M5', body: '', profit_minor: null, loss_minor: null,
  sort_index: 0, created_at: '2026-10-11T17:30:00+03:30', updated_at: '2026-10-11T17:30:00+03:30',
}
const issuesOf = (row: object): string[] => {
  const parsed = CardSchema.safeParse(row)
  return parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
}

describe('the setups every journal begins with', () => {
  it('are SP2L v1.0 and "no setup", under the registry’s own ids — and SP2L v1.0 carries the eight entry items and its own exit plan', () => {
    expect(SETUPS.map((setup) => setup.id)).toEqual(['SP2L@1.0', NO_SETUP_ID])
    expect(getSetup(SETUPS, 'SP2L@1.0')).toMatchObject({ name: 'SP2L', version: '1.0', own_exit_plan: 1 })
    // Shown exactly as the registry named it: `SP2L v1.0`.
    expect(setupTitle(getSetup(SETUPS, 'SP2L@1.0') as Setup)).toBe('SP2L v1.0')
    expect(checklistOf(SETUPS, 'SP2L@1.0')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8'])
    expect(getSetup(SETUPS, NO_SETUP_ID)).toMatchObject({ name: null, version: null, own_exit_plan: 0, checklist: [] })
    expect(setupTitle(getSetup(SETUPS, NO_SETUP_ID) as Setup)).toBeNull()
    // And each is a row the schema — and so the table — takes.
    for (const setup of SETUPS) expect(SetupSchema.safeParse(setup).success, setup.id).toBe(true)
  })

  it('gives an untagged card no checklist and no exception — not tagged is not SP2L', () => {
    expect(checklistOf(SETUPS, null)).toEqual([])
    expect(hasOwnExitPlan(SETUPS, null)).toBe(false)
    expect(hasOwnExitPlan(SETUPS, NO_SETUP_ID)).toBe(false)
    expect(hasOwnExitPlan(SETUPS, 'SP2L@1.0')).toBe(true)
  })

  it('gives a setup the list does not hold no checklist and no exception either — never a throw', () => {
    expect(getSetup(SETUPS, 'SP2L@9.9')).toBeNull()
    expect(checklistOf(SETUPS, 'SP2L@9.9')).toEqual([])
    expect(hasOwnExitPlan(SETUPS, 'SP2L@9.9')).toBe(false)
    expect(checklistOf([], 'SP2L@1.0')).toEqual([])
  })

  it('offers a picker every setup he still trades, and a retired one only to the card that already names it', () => {
    const retired: Setup = { ...(getSetup(SETUPS, 'SP2L@1.0') as Setup), retired_at: '2026-10-12T18:00:00+03:30' }
    const list = [retired, getSetup(SETUPS, NO_SETUP_ID) as Setup]
    expect(pickableSetups(SETUPS, null).map((setup) => setup.id)).toEqual(['SP2L@1.0', NO_SETUP_ID])
    expect(pickableSetups(list, null).map((setup) => setup.id)).toEqual([NO_SETUP_ID])
    expect(pickableSetups(list, NO_SETUP_ID).map((setup) => setup.id)).toEqual([NO_SETUP_ID])
    expect(pickableSetups(list, 'SP2L@1.0').map((setup) => setup.id)).toEqual(['SP2L@1.0', NO_SETUP_ID])
  })

  it('holds "no setup" to having no name, no version, no exit plan, no checklist and no retirement', () => {
    const none = getSetup(SETUPS, NO_SETUP_ID) as Setup
    expect(SetupSchema.safeParse({ ...none, name: 'None', version: '1' }).success).toBe(false)
    expect(SetupSchema.safeParse({ ...none, own_exit_plan: 1 }).success).toBe(false)
    expect(SetupSchema.safeParse({ ...none, retired_at: '2026-10-12T18:00:00+03:30' }).success).toBe(false)
    expect(SetupSchema.safeParse({ ...none, checklist: [{ item_id: '1', wording: 'x' }] }).success).toBe(false)
    // And every other setup to having both a name and a version, and each item id once.
    const sp2l = getSetup(SETUPS, 'SP2L@1.0') as Setup
    expect(SetupSchema.safeParse({ ...sp2l, name: null, version: null }).success).toBe(false)
    expect(SetupSchema.safeParse({ ...sp2l, version: null }).success).toBe(false)
    expect(SetupSchema.safeParse({ ...sp2l, checklist: [{ item_id: '1', wording: 'a' }, { item_id: '1', wording: 'b' }] }).success).toBe(false)
  })

  it('counts a leg under its first leg’s setup until it names its own', () => {
    expect(effectiveSetup(null, 'SP2L@1.0')).toEqual({ id: 'SP2L@1.0', inherited: true })
    expect(effectiveSetup(NO_SETUP_ID, 'SP2L@1.0')).toEqual({ id: NO_SETUP_ID, inherited: false })
    expect(effectiveSetup(null, null)).toBeNull()
  })
})

describe('a trade’s review on the row', () => {
  it('is null in all four on a trade nobody has answered, and a full answer parses back as it was given', () => {
    expect(CardSchema.parse(trade)).toMatchObject({ setup_id: null, checklist_answers: null, plan_adherence: null, mistake_tags: null, mt5_position_ticket: null })
    const answered = { ...trade, setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 8: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'] }
    expect(CardSchema.parse(answered)).toMatchObject(answered)
  })

  /**
   * The rule `CardSchema` held until 0029, as the pure function it now is — the same three cases, each naming the item
   * that does not belong. What refuses a card for it is the repository, at every write (`settings.integration.test.ts`).
   */
  it('finds an answer to an item the card’s setup does not have — and any answer on a card with no setup', () => {
    expect(answersOutsideSetup({ 1: 'YES' }, checklistOf(SETUPS, NO_SETUP_ID))).toEqual(['1'])
    expect(answersOutsideSetup({ 1: 'YES' }, checklistOf(SETUPS, null))).toEqual(['1'])
    expect(answersOutsideSetup({ 9: 'YES' }, checklistOf(SETUPS, 'SP2L@1.0'))).toEqual(['9'])
    expect(answersOutsideSetup({ 1: 'YES', 9: 'NO', 8: 'NO' }, checklistOf(SETUPS, 'SP2L@1.0'))).toEqual(['9'])
    // And finds nothing where there is nothing wrong: every item of the setup, and no answers at all.
    expect(answersOutsideSetup({ 1: 'YES', 8: 'NO' }, checklistOf(SETUPS, 'SP2L@1.0'))).toEqual([])
    expect(answersOutsideSetup(null, checklistOf(SETUPS, NO_SETUP_ID))).toEqual([])
  })

  /** Membership left the row schema with the registry: the shape is all it asks, so a setup he retires or one a backup predates still reads. */
  it('still reads a card whose setup the list does not hold: a read never depends on the list', () => {
    expect(issuesOf({ ...trade, setup_id: 'SP2L@9.9' })).toEqual([])
    expect(issuesOf({ ...trade, setup_id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', checklist_answers: { a1: 'YES' } })).toEqual([])
  })

  it('holds blank one way: null, never an empty object, an empty list, or the word "no" for not answered', () => {
    expect(issuesOf({ ...trade, setup_id: 'SP2L@1.0', checklist_answers: {} })).not.toEqual([])
    expect(issuesOf({ ...trade, mistake_tags: [] })).not.toEqual([])
    expect(issuesOf({ ...trade, setup_id: 'SP2L@1.0', checklist_answers: { 1: 'BLANK' } })).not.toEqual([])
  })

  it('refuses a setup id that is not an id, an answer or a tag the registry does not have, and a tag listed twice or out of order', () => {
    expect(issuesOf({ ...trade, setup_id: '' })).not.toEqual([])
    expect(issuesOf({ ...trade, setup_id: 'x'.repeat(41) })).not.toEqual([])
    expect(issuesOf({ ...trade, setup_id: 7 })).not.toEqual([])
    expect(issuesOf({ ...trade, setup_id: 'SP2L@1.0', checklist_answers: { 'Item 1': 'YES' } })).not.toEqual([])
    expect(issuesOf({ ...trade, plan_adherence: 'MOSTLY' })).not.toEqual([])
    expect(issuesOf({ ...trade, mistake_tags: ['SLEEPY'] })).not.toEqual([])
    expect(issuesOf({ ...trade, mistake_tags: ['CHASED', 'CHASED'] })).not.toEqual([])
    expect(issuesOf({ ...trade, mistake_tags: ['MOVED_STOP', 'CHASED'] })).not.toEqual([])
    expect(mistakeTagsOf(['MOVED_STOP', 'CHASED', 'CHASED'])).toEqual(['CHASED', 'MOVED_STOP'])
    expect(mistakeTagsOf([])).toBeNull()
  })

  it.each(['checklist_answers', 'plan_adherence', 'mistake_tags', 'mt5_position_ticket'] as const)('keeps %s off every kind but a trade', (column) => {
    const value = { checklist_answers: { 1: 'YES' }, plan_adherence: 'YES', mistake_tags: ['CHASED'], mt5_position_ticket: 'POSITION:7' }[column]
    // The plan names a setup here so that the only thing refused is the column itself (0030).
    expect(issuesOf({ ...trade, kind: 'PLAN', setup_id: 'SP2L@1.0', [column]: value })).toContain(`${column}: a PLAN card carries no ${column}`)
    expect(issuesOf({ ...trade, kind: 'NOTE', timeframe: null, [column]: value })).toContain(`${column}: a NOTE card carries no ${column}`)
  })

  /**
   * **The setup is a trade's and, since 0030, a plan's** (PLAN-1, owner's ruling 2026-10-13): the setup he means to
   * take it with, carried into the trade recorded from it. Still off every other kind — and the answers about an
   * execution (above) stay a trade's alone.
   */
  it('lets a plan name its setup, and keeps a setup off every kind that is neither a trade nor a plan', () => {
    expect(issuesOf({ ...trade, kind: 'PLAN', setup_id: 'SP2L@1.0' })).toEqual([])
    expect(issuesOf({ ...trade, kind: 'PLAN', setup_id: NO_SETUP_ID })).toEqual([])
    for (const kind of ['NOTE', 'ANALYSIS'] as const) {
      expect(issuesOf({ ...trade, kind, timeframe: null, setup_id: NO_SETUP_ID })).toContain(`setup_id: a ${kind} card carries no setup_id`)
    }
  })
})

describe('a trade’s review in a request', () => {
  it('rides the ordinary create and patch — his four — and the position is never his to send', () => {
    const his = { setup_id: 'SP2L@1.0', checklist_answers: { 2: 'NO' }, plan_adherence: 'NO', mistake_tags: ['OVERSIZED'] }
    expect(UpdateCardInputSchema.parse(his)).toEqual(his)
    expect(CreateCardInputSchema.safeParse({ account_id: trade.account_id, kind: 'TRADE', ...his }).success).toBe(true)
    expect(UpdateCardInputSchema.safeParse({ mt5_position_ticket: 'POSITION:7' }).success).toBe(false)
    expect(CreateCardInputSchema.safeParse({ account_id: trade.account_id, kind: 'TRADE', mt5_position_ticket: 'POSITION:7' }).success).toBe(false)
  })

  it('clears an answer by sending null — a patch that names nothing changes nothing', () => {
    expect(UpdateCardInputSchema.parse({ plan_adherence: null, mistake_tags: null })).toEqual({ plan_adherence: null, mistake_tags: null })
    expect(UpdateCardInputSchema.parse({})).toEqual({})
  })
})
