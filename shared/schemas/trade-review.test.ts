import { describe, expect, it } from 'vitest'

import { checklistOf, effectiveSetup, getSetup, hasOwnExitPlan, NO_SETUP_ID, SETUP_IDS } from '../setups/index.ts'
import { CreateCardInputSchema, UpdateCardInputSchema } from './card-input.ts'
import { CardSchema } from './card.ts'
import { mistakeTagsOf } from './trade-review.ts'

/**
 * **How a trade was taken, as the row and the request hold it** (migration 0023, session 6) — and the setup registry
 * the row reads.
 *
 * Red-proofs, each run against this file alone (five): an answer to an item the setup does not have accepted; an empty
 * answers object accepted (blank must be null, one way); `setup_id` allowed on a kind that is not a trade;
 * `mt5_position_ticket` accepted by the patch; an unknown setup id accepted — each turned a case below red.
 */
const trade = {
  id: '0f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', account_id: '11112f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', day: '2026-10-11', kind: 'TRADE',
  occurred_at: '2026-10-11T17:30:00+03:30', timeframe: 'M5', body: '', profit_minor: null, loss_minor: null,
  sort_index: 0, created_at: '2026-10-11T17:30:00+03:30', updated_at: '2026-10-11T17:30:00+03:30',
}
const issuesOf = (row: object): string[] => {
  const parsed = CardSchema.safeParse(row)
  return parsed.success ? [] : parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`)
}

describe('the setup registry', () => {
  it('begins with SP2L v1.0 and "no setup", and SP2L v1.0 carries the eight entry items and its own exit plan', () => {
    expect(SETUP_IDS).toEqual(['SP2L@1.0', NO_SETUP_ID])
    expect(getSetup('SP2L@1.0')).toMatchObject({ name: 'SP2L v1.0', ownExitPlan: true })
    expect(checklistOf('SP2L@1.0')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8'])
    expect(getSetup(NO_SETUP_ID)).toMatchObject({ name: null, ownExitPlan: false, checklist: [] })
  })

  it('gives an untagged card no checklist and no exception — not tagged is not SP2L', () => {
    expect(checklistOf(null)).toEqual([])
    expect(hasOwnExitPlan(null)).toBe(false)
    expect(hasOwnExitPlan(NO_SETUP_ID)).toBe(false)
    expect(hasOwnExitPlan('SP2L@1.0')).toBe(true)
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

  it('refuses an answer to an item the card’s setup does not have — and any answer on a card with no setup', () => {
    expect(issuesOf({ ...trade, setup_id: NO_SETUP_ID, checklist_answers: { 1: 'YES' } })).toEqual(['checklist_answers.1: this setup has no such checklist item'])
    expect(issuesOf({ ...trade, checklist_answers: { 1: 'YES' } })).toEqual(['checklist_answers.1: this setup has no such checklist item'])
    expect(issuesOf({ ...trade, setup_id: 'SP2L@1.0', checklist_answers: { 9: 'YES' } })).toEqual(['checklist_answers.9: this setup has no such checklist item'])
  })

  it('holds blank one way: null, never an empty object, an empty list, or the word "no" for not answered', () => {
    expect(issuesOf({ ...trade, setup_id: 'SP2L@1.0', checklist_answers: {} })).not.toEqual([])
    expect(issuesOf({ ...trade, mistake_tags: [] })).not.toEqual([])
    expect(issuesOf({ ...trade, setup_id: 'SP2L@1.0', checklist_answers: { 1: 'BLANK' } })).not.toEqual([])
  })

  it('refuses a setup, an answer or a tag the registries do not have, and a tag listed twice or out of order', () => {
    expect(issuesOf({ ...trade, setup_id: 'SP2L@9.9' })).not.toEqual([])
    expect(issuesOf({ ...trade, plan_adherence: 'MOSTLY' })).not.toEqual([])
    expect(issuesOf({ ...trade, mistake_tags: ['SLEEPY'] })).not.toEqual([])
    expect(issuesOf({ ...trade, mistake_tags: ['CHASED', 'CHASED'] })).not.toEqual([])
    expect(issuesOf({ ...trade, mistake_tags: ['MOVED_STOP', 'CHASED'] })).not.toEqual([])
    expect(mistakeTagsOf(['MOVED_STOP', 'CHASED', 'CHASED'])).toEqual(['CHASED', 'MOVED_STOP'])
    expect(mistakeTagsOf([])).toBeNull()
  })

  it.each(['setup_id', 'checklist_answers', 'plan_adherence', 'mistake_tags', 'mt5_position_ticket'] as const)('keeps %s off every kind but a trade', (column) => {
    const value = { setup_id: NO_SETUP_ID, checklist_answers: { 1: 'YES' }, plan_adherence: 'YES', mistake_tags: ['CHASED'], mt5_position_ticket: 'POSITION:7' }[column]
    expect(issuesOf({ ...trade, kind: 'PLAN', [column]: value })).toContain(`${column}: a PLAN card carries no ${column}`)
    expect(issuesOf({ ...trade, kind: 'NOTE', timeframe: null, [column]: value })).toContain(`${column}: a NOTE card carries no ${column}`)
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
