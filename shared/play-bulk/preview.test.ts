import { describe, expect, it } from 'vitest'

import type { PlayBook } from '../plays/named-at.ts'
import { type BulkCard, bulkBook } from './groups.ts'
import { type BulkFacts, bulkPreviewOf, sameExpect } from './preview.ts'
import type { PastedCard } from './refusal.ts'

/**
 * **The preview names every card** (SETUP-BULK-1, D-1189) — on a journal shaped like his own first use: a position of three legs
 * of which two are pasted, a pair on another play, a lone trade. Red-proofs, each against this file alone: a card brought along
 * left out of the lists; the cards that follow leg 1 left out of the count.
 */
const TARGET = { id: 'NEW', retired_at: null, created_at: '2026-12-02T10:58:00+03:30' }
const card = (ref: string, extra: Partial<BulkCard> = {}): BulkCard => ({
  id: ref, ref, kind: 'TRADE', trade: true, day: '2026-11-23', occurred_at: '2026-11-23T12:55:00+03:30', symbol: 'XAUUSD', direction: 'SHORT',
  setup_id: 'NONE', from_plan_card_id: null, mt5_ticket: null, pyramid_id: null, leg_index: null, binned: false, answers: false, open: false, ...extra,
})
const plan = (ref: string, extra: Partial<BulkCard> = {}): BulkCard => card(ref, { kind: 'PLAN', trade: false, symbol: null, direction: null, ...extra })
const leg = (k: number, extra: Partial<BulkCard> = {}): BulkCard =>
  card(`T-${String(k)}`, { from_plan_card_id: `P-${String(k)}`, mt5_ticket: `DEAL:${String(k)}`, pyramid_id: 'DEAL:1', leg_index: k, setup_id: k === 1 ? 'NONE' : null, ...extra })

const JOURNAL: readonly BulkCard[] = [
  leg(1), plan('P-1'), leg(2), plan('P-2'), leg(3), plan('P-3'),
  card('T-4', { from_plan_card_id: 'P-4', setup_id: 'OTHER' }), plan('P-4', { setup_id: 'OTHER' }),
  card('T-5', { from_plan_card_id: 'P-5', open: true }), plan('P-5'),
  card('T-6', { setup_id: 'NEW' }),
]
const pastedOf = (one: BulkCard, extra: Partial<PastedCard> = {}): [string, PastedCard] =>
  [one.ref, { ref: one.ref, card_id: one.id, account_id: 'here', account_name: 'Alpari', kind: one.kind, binned: one.binned, carries: true, ...extra }]
const NO_PLAYS: PlayBook = { cards: [], exits: [], histories: new Map() }

const facts = (refs: readonly string[], extra: Partial<BulkFacts> = {}, cards: readonly BulkCard[] = JOURNAL): BulkFacts => ({
  refs, accountId: 'here', target: TARGET, pasted: new Map(cards.map((one) => pastedOf(one))), book: bulkBook(cards),
  twin: false, sim: false, offList: false, mayHoldOrder: () => false, plays: NO_PLAYS, ...extra,
})
const refsOf = (rows: readonly { ref: string }[]): string[] => rows.map((row) => row.ref)

describe('the preview', () => {
  it('counts and names every card that would move: the pasted with its pair, then what came along and why', () => {
    const shown = bulkPreviewOf(facts(['T-1', 'T-2', 'T-4']))
    expect(shown.changing.map(refsOf)).toEqual([['T-1', 'P-1', 'T-2', 'P-2'], ['T-4', 'P-4']])
    expect(shown.pulled.map((row) => [row.ref, row.why])).toEqual([
      ['T-3', { by: 'leg', ref: 'T-1', leg: 3, follows: true }], ['P-3', { by: 'plan', ref: 'T-3' }],
    ])
    expect(shown.counts).toEqual({ cards: 8, trades: 4, plans: 4 })
    expect([shown.read, shown.found, shown.unchanged, shown.already, shown.blocked]).toEqual([3, 3, [], [], null])
    // Every card that changes stands in one of the two lists, once.
    expect([...shown.changing.flat(), ...shown.pulled].map((row) => row.card_id).sort()).toEqual([...shown.expect.changing].sort())
  })

  it('says the play each card is read under now — a later leg’s is its leg 1’s', () => {
    const shown = bulkPreviewOf(facts(['T-1', 'T-4']))
    expect(Object.fromEntries([...shown.changing.flat(), ...shown.pulled].map((row) => [row.ref, row.from]))).toEqual({
      'T-1': 'NONE', 'P-1': 'NONE', 'T-2': 'NONE', 'P-2': 'NONE', 'T-3': 'NONE', 'P-3': 'NONE', 'T-4': 'OTHER', 'P-4': 'OTHER',
    })
  })

  it('writes the legs of nobody: the two that follow leg 1 change and are not among the written', () => {
    const { expect: said } = bulkPreviewOf(facts(['T-1']))
    expect(said.written).toEqual([
      { card_id: 'T-1', setup_id: 'NONE' }, { card_id: 'P-1', setup_id: 'NONE' }, { card_id: 'P-2', setup_id: 'NONE' }, { card_id: 'P-3', setup_id: 'NONE' },
    ])
    expect(said.changing).toHaveLength(6)
  })

  it('lists what stays, each with its reason, and the rest still moves', () => {
    const there = card('T-7')
    const shown = bulkPreviewOf(facts(['X-1', 'T-7', 'T-5', 'T-4'], { pasted: new Map([...JOURNAL.map((one) => pastedOf(one)), pastedOf(there, { account_id: 'there', account_name: 'Cup' })]) }))
    expect(shown.unchanged.map(({ ref, reason }) => [ref, reason])).toEqual([
      ['X-1', { code: 'NOT_FOUND' }], ['T-7', { code: 'OTHER_ACCOUNT', account: 'Cup' }], ['T-5', { code: 'OPEN' }], ['P-5', { code: 'GROUP', ref: 'T-5' }],
    ])
    expect([shown.read, shown.found, shown.counts.cards]).toEqual([4, 3, 2])
  })

  it('a card that reads the play already is counted apart and not written — and a group of such is asked nothing', () => {
    const asked: string[] = []
    const shown = bulkPreviewOf(facts(['T-6'], { mayHoldOrder: (id) => { asked.push(id); return true } }))
    expect([refsOf(shown.already), shown.counts.cards, shown.unchanged, asked]).toEqual([['T-6'], 0, [], []])
    const half = [card('T-1', { from_plan_card_id: 'P-1', setup_id: 'NEW' }), plan('P-1')]
    const pair = bulkPreviewOf(facts(['T-1'], {}, half))
    expect([refsOf(pair.already), pair.changing.map(refsOf), pair.expect.written]).toEqual([['T-1'], [['P-1']], [{ card_id: 'P-1', setup_id: 'NONE' }]])
  })

  it('says how many closed trades would read «named after the close», by D-1187’s rule', () => {
    const plays: PlayBook = {
      cards: [...JOURNAL], exits: ['T-1', 'T-2', 'T-3', 'T-4'].map((id) => ({ settles_card_id: id, occurred_at: '2026-11-23T15:00:00+03:30' })),
      histories: new Map([['T-1', [{ at: '2026-11-23T09:25:00Z', to: 'NONE' }]], ['T-4', [{ at: '2026-11-23T09:00:00Z', to: 'NEW' }, { at: '2026-11-25T09:00:00Z', to: 'OTHER' }]]]),
    }
    // The position's three legs; not T-4, which named the target before it closed.
    expect(bulkPreviewOf(facts(['T-1', 'T-4'], { plays })).after_close).toBe(3)
  })

  it('says when the cards are older than the play — never of «Main», which has no day it was made', () => {
    expect(bulkPreviewOf(facts(['T-4'])).older).toEqual({ made_at: TARGET.created_at, cards: 2 })
    expect(bulkPreviewOf(facts(['T-4'], { target: { ...TARGET, created_at: '2026-11-01T10:00:00+03:30' } })).older).toBeNull()
    expect(bulkPreviewOf(facts(['T-4'], { target: { ...TARGET, id: 'NONE' } })).older).toBeNull()
  })

  it('with no play pressed, looks the codes up and moves nothing', () => {
    const shown = bulkPreviewOf(facts(['T-1', 'X-1'], { target: null }))
    expect([shown.read, shown.found, shown.counts.cards, shown.changing]).toEqual([2, 1, 0, []])
    expect(refsOf(shown.unchanged)).toEqual(['X-1'])
  })

  it('refuses the whole action, and draws no row, in the simulator, for a retired play, and past 500 cards', () => {
    for (const [extra, by] of [[{ sim: true }, 'SIM'], [{ target: { ...TARGET, retired_at: TARGET.created_at } }, 'RETIRED']] as const) {
      const shown = bulkPreviewOf(facts(['T-1'], extra))
      expect([shown.blocked, shown.changing, shown.expect]).toEqual([by, [], { setup_id: null, written: [], changing: [] }])
    }
    const many = [plan('P-0'), ...Array.from({ length: 500 }, (_, at) => card(`T-${String(at)}`, { from_plan_card_id: 'P-0' }))]
    expect(bulkPreviewOf(facts(['P-0'], {}, many)).blocked).toBe('TOO_MANY')
    expect(bulkPreviewOf(facts(['P-0'], {}, many.slice(0, 500))).counts.cards).toBe(500)
  })
})

describe('whether the write finds what he confirmed', () => {
  const said = { setup_id: 'NEW', written: [{ card_id: 'a', setup_id: null }, { card_id: 'b', setup_id: 'NONE' }], changing: ['a', 'b', 'c'] }
  it('whatever order they are in', () => {
    expect(sameExpect(said, { setup_id: 'NEW', written: [...said.written].reverse(), changing: ['c', 'a', 'b'] })).toBe(true)
  })
  it('not when a card names another play now, one more would be written, or one more would follow', () => {
    expect(sameExpect(said, { ...said, written: [{ card_id: 'a', setup_id: 'NONE' }, { card_id: 'b', setup_id: 'NONE' }] })).toBe(false)
    expect(sameExpect(said, { ...said, written: [...said.written, { card_id: 'c', setup_id: null }] })).toBe(false)
    expect(sameExpect(said, { ...said, changing: [...said.changing, 'd'] })).toBe(false)
  })
  it('not when it was asked of another play', () => {
    expect(sameExpect(said, { ...said, setup_id: 'OTHER' })).toBe(false)
  })
})
