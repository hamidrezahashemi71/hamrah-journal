import { describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { duplicateFieldsOf, NOT_CARRIED, withOriginLine } from './fields.ts'
import { duplicateOffer, planStateOf } from './offer.ts'
import { duplicatePlace } from './place.ts'
import { originLineOf } from './words.ts'

/**
 * PLAN-DUP-1 (D-1116), its decisions with no database. Red-proofs, each against this file alone: a column dropped from the
 * carried ones; the group carried; the trigger's need left behind; an ended plan's expiry kept; a plan-live taken for an ended
 * one; plan-unknown, settle-read, no-facts or a live alternative taken for an open one; a null key read as "no order"; the second level of a
 * duplicate; the clock before the source; a refused parent not passed over.
 */
const PLAN = CARD_KINDS.PLAN

/** Every column a #plan's payload declares that a duplicate takes from its source — his ruling: every field. */
const CARRIED = [
  'body', 'timeframe', 'setup_id', 'analysis_card_id', 'entry_type', 'grade',
  'plan_sources', 'invalidation_kind', 'invalidation_level_scaled', 'at_1r_action', 'leg2_condition', 'exit_by_minute',
  'trigger_required', 'target_rule', 'structural_cancel_price_scaled', 'structural_cancel_reason', 'plan_expiry_broker_minute',
  'target2_price_scaled', 'part1_lots_hundredths',
  'symbol', 'direction', 'entry_price_scaled', 'stop_price_scaled', 'target_price_scaled', 'volume_lots_hundredths', 'risk_input_mode', 'risk_pct_bp',
]
const declared = Object.keys(PLAN.schema.shape)
/** A plan whose every declared column holds its own name, so a column carried from another would show. */
const source = { kind: PLAN.id, ...Object.fromEntries(declared.map((column) => [column, `${column}’s`])) } as unknown as Card
const OPEN = { ended: false, drawnFromLives: true }

describe('what a duplicate takes', () => {
  it('every column of the plan’s payload is carried or named as not — a new one is a decision', () => {
    expect([...CARRIED, ...Object.keys(NOT_CARRIED)].sort()).toEqual([...declared].sort())
  })

  it('each as the source has it, and none of the others', () => {
    expect(duplicateFieldsOf(source, OPEN)).toEqual(Object.fromEntries(CARRIED.map((column) => [column, `${column}’s`])))
  })

  it('but the expiry of a plan that ended, and a link to a card that no longer lives', () => {
    expect(duplicateFieldsOf(source, { ended: true, drawnFromLives: true })).toEqual({ ...duplicateFieldsOf(source, OPEN), plan_expiry_broker_minute: null })
    expect(duplicateFieldsOf(source, { ended: false, drawnFromLives: false })).toEqual({ ...duplicateFieldsOf(source, OPEN), analysis_card_id: null })
  })

  it('on another day, one line at the end of his text — and nothing with no reference to name', () => {
    expect(originLineOf('fa', 'P-NKA0D')).toBe('تکثیر از P-NKA0D')
    expect(originLineOf('en', 'P-NKA0D')).toBe('Duplicated from P-NKA0D')
    expect(originLineOf('fa', null)).toBeNull()
    expect(withOriginLine('Buy the sweep.', 'تکثیر از P-NKA0D')).toBe('Buy the sweep.\nتکثیر از P-NKA0D')
    expect(withOriginLine('', 'تکثیر از P-NKA0D')).toBe('تکثیر از P-NKA0D')
    expect(withOriginLine('Buy the sweep.', null)).toBe('Buy the sweep.')
  })
})

describe('when it is offered', () => {
  /** Every key S7 can say (`OwnOrdersReason`, and the either/or's own), one it cannot, and no reader at all. */
  const KEYS = ['no-live', 'resend', 'plan-waiting', 'plan-live', 'plan-cancelling', 'plan-unknown', 'plan-filled', 'no-facts', 'settle-read', 'sibling-live', 'sibling-filled', 'sibling-unread', 'sibling-by-hand', 'ticketed', 'by-hand', 'another', null]
  const offered = (state: 'open' | 'ended' | 'other', siblingLive = false): (string | null)[] => KEYS.filter((key) => duplicateOffer(state, key, siblingLive).offered)

  // S7's five of D-1273 and D-1274 are said over orders of its own that are none or over: the offer is what it was before them.
  it('on an open plan: beside its order, live or not — never in doubt of it, never beside a live alternative, never once filled', () => {
    expect(offered('open')).toEqual(['no-live', 'resend', 'plan-waiting', 'plan-live', 'plan-cancelling', 'sibling-filled', 'sibling-unread', 'sibling-by-hand', 'ticketed', 'by-hand'])
  })

  it('on no plan while an alternative of its either/or has an order that has not ended — whatever its own key', () => {
    expect([offered('open', true), offered('ended', true)]).toEqual([[], []])
    expect(duplicateOffer('open', 'plan-live', true)).toEqual({ offered: false, why: 'orders' })
  })

  it('on one that ended: only when none of its orders is or may be live', () => {
    expect(offered('ended')).toEqual(['no-live', 'resend', 'sibling-filled', 'sibling-unread', 'sibling-by-hand', 'ticketed', 'by-hand'])
  })

  it('on no other plan, whatever its orders', () => {
    expect(offered('other')).toEqual([])
  })

  it('says why: an order, or the plan’s own state', () => {
    expect(duplicateOffer('ended', 'plan-live', false)).toEqual({ offered: false, why: 'orders' })
    expect(duplicateOffer('open', null, false)).toEqual({ offered: false, why: 'orders' })
    expect(duplicateOffer('open', 'plan-filled', false)).toEqual({ offered: false, why: 'state' })
    expect(duplicateOffer('other', 'no-live', false)).toEqual({ offered: false, why: 'state' })
  })

  it('a plan is ended by its closure alone; missed or recorded, it is neither; of words alone, it is open', () => {
    const none = { closed: false, missed: false, recorded: false }
    expect(planStateOf(none)).toBe('open')
    expect(planStateOf({ ...none, closed: true })).toBe('ended')
    expect(planStateOf({ ...none, missed: true })).toBe('other')
    expect(planStateOf({ ...none, recorded: true })).toBe('other')
    expect(planStateOf({ closed: true, missed: false, recorded: true })).toBe('other')
  })
})

describe('where it is written', () => {
  const card = (id: string, time: string, more: Partial<Card> = {}): Card => ({
    id, kind: PLAN.id, account_id: 'a', day: '2026-12-01', occurred_at: `2026-12-01T${time}+03:30`, sort_index: 0, deleted_at: null,
    analysis_card_id: null, from_plan_card_id: null, settles_card_id: null, live_of_card_id: null, attached_to_card_id: null, moved_to_at: null, moved_to_index: null, ...more,
  }) as unknown as Card
  const at = '2026-12-01T13:00:05+03:30'
  const place = (of: Card, parent: Card | null = null, today = '2026-12-01') =>
    duplicatePlace({ at, today, sortIndex: 9, source: of, sourceParent: parent, day: parent === null ? [of] : [of, parent], chainOf: (id) => (id === of.id && parent !== null ? [of.id, parent.id] : [id]) })

  it('under its source, at now', () => {
    expect(place(card('s', '10:00:00'))).toEqual({ day: '2026-12-01', occurred_at: at, parentId: 's' })
  })

  it('under a source written for later: at that source’s own moment', () => {
    expect(place(card('s', '15:30:00'))).toEqual({ day: '2026-12-01', occurred_at: '2026-12-01T15:30:00+03:30', parentId: 's' })
  })

  // FEED-MOVE-1 (D-1180): at now, it would stand before the plan it is drawn under, and the attach would refuse it.
  it('under a source he moved later in the day: the second after where it is drawn', () => {
    const made = place(card('s', '10:00:00', { moved_to_at: '2026-12-01T12:00:00.000Z', moved_to_index: 4.5 })) // 15:30 in Tehran
    expect(made).toMatchObject({ day: '2026-12-01', parentId: 's' })
    expect(Date.parse(made?.occurred_at ?? '')).toBe(Date.parse('2026-12-01T12:00:01Z'))
  })

  it('a duplicate of a duplicate goes under the same source — one level only', () => {
    const origin = card('s', '10:00:00')
    expect(place(card('d', '11:00:00', { attached_to_card_id: 's' }), origin)?.parentId).toBe('s')
  })

  it('a plan he drew under a card of another kind takes it itself', () => {
    const analysis = card('x', '09:00:00', { kind: CARD_KINDS.ANALYSIS.id })
    expect(place(card('s', '10:00:00', { attached_to_card_id: 'x' }), analysis)?.parentId).toBe('s')
  })

  it('a parent the attach refuses is passed over for the source', () => {
    const moved = card('s', '10:00:00', { day: '2026-11-30' })
    expect(place(card('d', '11:00:00', { attached_to_card_id: 's' }), moved)?.parentId).toBe('d')
  })

  it('from another day: today, at now, under nothing', () => {
    expect(place(card('s', '10:00:00', { day: '2026-11-30', occurred_at: '2026-11-30T18:00:00+03:30' }))).toEqual({ day: '2026-12-01', occurred_at: at, parentId: null })
  })

  it('a source the attach refuses outright is nowhere', () => {
    expect(place(card('s', '10:00:00', { deleted_at: at }))).toBeNull()
  })
})
