import { describe, expect, it } from 'vitest'

import { attachRefusal, type AttachCard } from '../../shared/attach/rules.ts'
import { CARD_KINDS, movesInDay } from '../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import { feedKey, feedThreads, inFeedOrder } from '../../shared/feed-move/order.ts'
import type { FeedPlace } from '../../shared/schemas/feed-place.ts'
import { decideMove, decidePutBack, placeBetween, placeOf, type Gap } from './feed-move.ts'

/**
 * **Where a moved card stands** (FEED-MOVE-1, D-1181) — by hand, and then on synthetic days, act after act.
 *
 * Red-proofs, each against this file alone: `HOLDS_RECORD` not asked ("the record was rearranged"), asked of live cards only (the
 * bin's); the put-back not asked the refusals; the kind not asked; the middle halved once, not while it is whole ("a whole
 * number"); a card dropped back home given a place; the bin's positions not counted as taken; the neighbours not checked; the undo of a detach waived for a record ("drawn later by an undo").
 */
const { ANALYSIS, PLAN, NOTE, TRADE, RESULT } = CARD_KINDS
const DAY = '2026-11-30'
interface Card extends AttachCard { readonly moved_to_at: string | null }
const card = (id: string, kind: CardKindId, time: string, sort: number, more: Partial<Card> = {}): Card => ({
  id, kind, account_id: 'a', day: DAY, occurred_at: `${DAY}T${time}:00+03:30`, sort_index: sort, deleted_at: null, analysis_card_id: null,
  from_plan_card_id: null, settles_card_id: null, live_of_card_id: null, attached_to_card_id: null, moved_to_at: null, moved_to_index: null, ...more,
})
const placed = (one: Card, place: FeedPlace | null): Card => ({ ...one, moved_to_at: place?.at ?? null, moved_to_index: place?.index ?? null })
const livingOf = (cards: readonly Card[]): Card[] => cards.filter((one) => one.deleted_at === null)
/** The cards under a card, in every state — as the server walks them. */
function cardsUnder(id: string, cards: readonly Card[]): Card[] {
  const seen = new Set<string>()
  const walk = (from: string): Card[] => cards.filter((one) => one.attached_to_card_id === from && !seen.has(one.id)).flatMap((one) => { seen.add(one.id); return [one, ...walk(one.id)] })
  return walk(id)
}
const kindsUnder = (id: string, cards: readonly Card[]): CardKindId[] => cardsUnder(id, cards).map(({ kind }) => kind)
const drawn = (cards: readonly Card[]): string[] => feedThreads(livingOf(cards), 'oldest').map(({ card: one }) => one.id)
const move = (one: Card, gap: Gap, cards: readonly Card[]) => decideMove(one, gap, { live: livingOf(cards), everyState: cards, kindsUnder: kindsUnder(one.id, cards) })
const putBack = (one: Card, place: FeedPlace | null, insteadOf: FeedPlace | null, cards: readonly Card[], left: Pick<Card, 'day' | 'occurred_at'> = one) =>
  decidePutBack(one, { place, insteadOf, day: left.day, occurredAt: left.occurred_at }, { everyState: cards, kindsUnder: kindsUnder(one.id, cards) })

describe('placeBetween', () => {
  it('is strictly between, and never a whole number — halved while it is one', () => {
    expect([placeBetween(2, 3, []), placeBetween(2, 6, []), placeBetween(0, 4, []), placeBetween(-1, 1, [])]).toEqual([2.5, 2.5, 0.5, -0.5])
    for (const [lo, hi] of [[2, 6], [0, 4], [0, 8], [-8, 8], [1, 1025]] as const) {
      const index = placeBetween(lo, hi, []) ?? Number.NaN
      expect([index > lo, index < hi, Number.isInteger(index)], `${String(lo)}, ${String(hi)}`).toEqual([true, true, false])
    }
  })

  it('stands half a step out of an open end, past whatever stands there already', () => {
    expect([placeBetween(5, null, []), placeBetween(5.5, null, []), placeBetween(null, 3, []), placeBetween(null, 2.5, [])]).toEqual([5.5, 6.5, 2.5, 1.5])
    expect(placeBetween(null, null, [])).toBeNull()
  })

  it('keeps off a position in use between the two — a card in the bin holds its own', () => {
    expect([placeBetween(2, 3, [2.5]), placeBetween(2, null, [3, 2.5]), placeBetween(null, 3, [2, 1.5])]).toEqual([2.25, 2.25, 2.5])
  })

  it('answers nothing when a real number has nothing left there', () => {
    let hi = 3
    let drops = 0
    for (let index = placeBetween(2, hi, []); index !== null; index = placeBetween(2, hi, [])) {
      hi = index
      drops += 1
    }
    expect(drops).toBeGreaterThan(45)
    expect(placeBetween(2, hi, [])).toBeNull()
  })
})

describe('his drop between two cards', () => {
  // His day of 2026-11-30: a result at 13:14, two plans at 13:16, and the analysis he wrote before them, timed 13:20.
  const result = card('result', RESULT.id, '13:14', 9)
  const buy = card('buy', PLAN.id, '13:16', 4)
  const sell = card('sell', PLAN.id, '13:16', 5)
  const analysis = card('analysis', ANALYSIS.id, '13:20', 6)
  const day = [result, buy, sell, analysis]

  it('lands in the gap he named — between two of one minute, before both, and at either end', () => {
    for (const [gap, order] of [
      [{ olderId: 'buy', newerId: 'sell' }, ['result', 'buy', 'analysis', 'sell']],
      [{ olderId: 'result', newerId: 'buy' }, ['result', 'analysis', 'buy', 'sell']],
      [{ olderId: null, newerId: 'result' }, ['analysis', 'result', 'buy', 'sell']],
    ] as const) {
      const decision = move(analysis, gap, day)
      if (decision.refusal !== null) throw new Error(decision.refusal)
      expect(drawn([result, buy, sell, placed(analysis, decision.place)])).toEqual(order)
    }
    const last = move(buy, { olderId: 'analysis', newerId: null }, day)
    expect(last).toEqual({ refusal: null, place: { at: '2026-11-30T09:50:00.000Z', index: 6.5 } })
  })

  it('takes the older neighbour’s instant, and the newer one’s at the start of the day', () => {
    expect(move(analysis, { olderId: 'result', newerId: 'buy' }, day)).toEqual({ refusal: null, place: { at: '2026-11-30T09:44:00.000Z', index: 9.5 } })
    expect(move(analysis, { olderId: null, newerId: 'result' }, day)).toEqual({ refusal: null, place: { at: '2026-11-30T09:44:00.000Z', index: 8.5 } })
  })

  it('dropped back where its own time puts it, is at its own time again', () => {
    const moved = placed(analysis, { at: '2026-11-30T09:46:00.000Z', index: 4.5 })
    expect(move(moved, { olderId: 'sell', newerId: null }, [result, buy, sell, moved])).toEqual({ refusal: null, place: null })
    expect(move(analysis, { olderId: 'sell', newerId: null }, day), 'and never moved, stays').toEqual({ refusal: null, place: null })
    expect(move(analysis, { olderId: null, newerId: null }, [analysis]), 'alone in its day').toEqual({ refusal: null, place: null })
  })

  it('refuses two cards that are not neighbours now — one landed between, one left, the ends, its own', () => {
    const landed = card('landed', TRADE.id, '13:15', 10)
    expect(move(analysis, { olderId: 'result', newerId: 'buy' }, [...day, landed])).toEqual({ refusal: 'DAY_CHANGED' })
    for (const gap of [{ olderId: 'gone', newerId: 'buy' }, { olderId: 'result', newerId: 'gone' }, { olderId: null, newerId: 'buy' }, { olderId: 'buy', newerId: null }, { olderId: 'buy', newerId: 'result' }, { olderId: 'analysis', newerId: null }, { olderId: 'buy', newerId: 'buy' }, { olderId: null, newerId: null }]) {
      expect(move(analysis, gap, day), JSON.stringify(gap)).toEqual({ refusal: 'DAY_CHANGED' })
    }
    const nested = { ...sell, attached_to_card_id: 'buy' }
    expect(move(analysis, { olderId: 'buy', newerId: 'sell' }, [result, buy, nested, analysis]), 'the inside of a thread is no gap').toEqual({ refusal: 'DAY_CHANGED' })
  })

  it('refuses what MetaTrader wrote, a nested card, and one that carries a record — in the bin as well', () => {
    const gap = { olderId: null, newerId: 'result' }
    expect(move(result, { olderId: 'buy', newerId: 'sell' }, day)).toEqual({ refusal: 'NOT_HIS' })
    expect(move({ ...analysis, attached_to_card_id: 'sell' }, gap, day)).toEqual({ refusal: 'NESTED' })
    const note = card('note', NOTE.id, '13:25', 7, { attached_to_card_id: 'analysis' })
    const trade = card('trade', TRADE.id, '13:30', 8, { attached_to_card_id: 'note' })
    expect(move(analysis, gap, [...day, note])).toMatchObject({ refusal: null })
    expect(move(analysis, gap, [...day, note, trade])).toEqual({ refusal: 'HOLDS_RECORD' })
    expect(move(analysis, gap, [...day, note, { ...trade, deleted_at: `${DAY}T14:00:00+03:30` }])).toEqual({ refusal: 'HOLDS_RECORD' })
  })

  it('says there is no room rather than write a place the table would refuse', () => {
    const full = [card('a', NOTE.id, '10:00', 2), card('b', NOTE.id, '10:00', 3, { moved_to_at: '2026-11-30T06:30:00.000Z', moved_to_index: 2.0000000000000004 }), card('c', NOTE.id, '12:00', 4)]
    expect(move(full[2] as Card, { olderId: 'a', newerId: 'b' }, full)).toEqual({ refusal: 'NO_ROOM' })
    const beyond = { ...card('beyond', NOTE.id, '10:00', 1), occurred_at: '9999-12-31T23:59:59-12:00' } // only a hand-edited file holds one
    expect(move(card('own', NOTE.id, '10:00', 2), { olderId: 'beyond', newerId: null }, [beyond, card('own', NOTE.id, '10:00', 2)])).toEqual({ refusal: 'NO_ROOM' })
  })
})

describe('the fifteen seconds’ undo', () => {
  const place = { at: '2026-11-30T09:46:00.000Z', index: 4.5 }
  const [own, other] = [card('own', PLAN.id, '13:20', 6), card('other', NOTE.id, '13:16', 4)]

  it('puts back the place it held before, or none', () => {
    expect(putBack(placed(own, place), null, place, [own, other])).toEqual({ refusal: null, place: null })
    expect(putBack(placed(own, { ...place, index: 3.5 }), place, { ...place, index: 3.5 }, [own, other])).toEqual({ refusal: null, place })
  })

  it('only while it stands where that move left it, and no other card took the place since', () => {
    expect(putBack(placed(own, { ...place, index: 3.5 }), null, place, [own, other])).toEqual({ refusal: 'DAY_CHANGED' })
    expect(putBack(own, null, place, [own, other])).toEqual({ refusal: 'DAY_CHANGED' })
    const binned = { ...placed(other, place), deleted_at: `${DAY}T14:00:00+03:30` }
    expect(putBack(own, place, null, [own, binned])).toEqual({ refusal: 'DAY_CHANGED' })
  })

  it('never over his own edit of the time or the day since — the move had left it no place to tell by', () => {
    expect(putBack(own, place, null, [own, other])).toEqual({ refusal: null, place })
    expect(putBack(own, place, null, [own, other], { ...own, occurred_at: `${DAY}T09:50:00Z` }), 'the same instant, written otherwise').toEqual({ refusal: null, place })
    expect(putBack(own, place, null, [own, other], { ...own, occurred_at: `${DAY}T10:00:00+03:30` })).toEqual({ refusal: 'DAY_CHANGED' })
    expect(putBack({ ...own, day: '2026-12-01' }, place, null, [own, other], own)).toEqual({ refusal: 'DAY_CHANGED' })
  })

  it('is asked everything a move is', () => {
    const moved = placed(own, place)
    expect(putBack({ ...moved, kind: TRADE.id }, null, place, [own])).toEqual({ refusal: 'NOT_HIS' })
    expect(putBack({ ...moved, attached_to_card_id: 'other' }, null, place, [own, other])).toEqual({ refusal: 'NESTED' })
    expect(putBack(moved, null, place, [moved, card('trade', TRADE.id, '13:30', 8, { attached_to_card_id: 'own' })])).toEqual({ refusal: 'HOLDS_RECORD' })
  })
})

/**
 * **What a move can never do, asked after every move, put-back and undone detach** (the plan's §1.7): synthetic days with ties, records under his own cards,
 * nested cards, the bin and its restore, put-backs, late arrivals and edited times. A seed of its own each, no package: a red
 * names the seed and the act, and fails the same way twice.
 */
describe('on synthetic days, whatever he does', () => {
  /** mulberry32 — a small, well-known generator: enough to wander, and the same walk every run. */
  function randomOf(seed: number): () => number {
    let state = seed
    return () => {
      state = (state + 0x6d2b79f5) | 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
    }
  }
  const KINDS = [ANALYSIS.id, PLAN.id, NOTE.id, TRADE.id, RESULT.id]
  /** A minute out of forty: ties are common, as on his days. */
  const timeOf = (minute: number): string => `13:${String(10 + minute).padStart(2, '0')}`
  const records = (cards: readonly Card[]): string[] => feedThreads(cards, 'oldest').map(({ card: one }) => one).filter((one) => !movesInDay(one.kind)).map((one) => one.id)

  function walk(seed: number, acts: number): { moved: number; undone: number; rehung: number } {
    const random = randomOf(seed)
    const pick = <T,>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)]
    let next = 0
    const fresh = (): Card => { next += 1; return card(`c${String(next).padStart(3, '0')}`, pick(KINDS) ?? NOTE.id, timeOf(Math.floor(random() * 40)), next) }
    let cards: Card[] = Array.from({ length: 12 }, fresh)
    let last: { readonly left: Card; readonly was: FeedPlace | null; readonly now: FeedPlace | null } | null = null
    let taken: { readonly id: string; readonly from: string } | null = null
    const count = { moved: 0, undone: 0, rehung: 0 }
    const replace = (one: Card): void => { cards = cards.map((old) => (old.id === one.id ? one : old)) }

    for (let act = 0; act < acts; act += 1) {
      const where = `seed ${String(seed)}, act ${String(act)}`
      const living = livingOf(cards)
      const one = pick(living)
      if (one === undefined) { cards = [...cards, fresh()]; continue }
      const turn = random()
      const [before, binTooBefore] = [records(living), records(cards)]

      if (turn < 0.45) {
        const roots = feedThreads(living, 'oldest').filter(({ depth, card: root }) => depth === 0 && root.id !== one.id).map(({ card: root }) => root.id)
        const gap = Math.floor(random() * (roots.length + 1))
        const [olderId, newerId] = [roots[gap - 1] ?? null, roots[gap] ?? null]
        const decision = move(one, { olderId, newerId }, cards)
        if (decision.refusal !== null) {
          expect(['NOT_HIS', 'NESTED', 'HOLDS_RECORD'], where).toContain(decision.refusal)
          continue
        }
        replace(placed(one, decision.place))
        const after = feedThreads(livingOf(cards), 'oldest').filter(({ depth }) => depth === 0).map(({ card: root }) => root.id)
        expect([after[gap - 1] ?? null, after[gap], after[gap + 1] ?? null], `${where}: not in the gap it was dropped in`).toEqual([olderId, one.id, newerId])
        last = { left: one, was: placeOf(one), now: decision.place }
        count.moved += 1
      } else if (turn < 0.55 && last !== null) {
        const { left, was, now } = last
        const held = cards.find((some) => some.id === left.id)
        last = null
        if (held === undefined || held.deleted_at !== null) continue
        const decision = putBack(held, was, now, cards, left)
        if (decision.refusal !== null) continue
        replace(placed(held, decision.place))
        expect([placeOf(cards.find((some) => some.id === left.id) as Card), held.occurred_at], `${where}: the undo is not exact`).toEqual([was, left.occurred_at])
        count.undone += 1
      } else if (turn < 0.7) {
        const undo = random() < 0.5 ? taken : null
        const child = undo === null ? one : living.find((some) => some.id === undo.id && some.attached_to_card_id === null)
        const parent = undo === null ? pick(living) : living.find((some) => some.id === undo.from)
        if (undo !== null) taken = null
        if (child === undefined || parent === undefined) continue
        const chain: string[] = []
        for (let at: string | null = parent.id; at !== null && !chain.includes(at); at = cards.find((some) => some.id === at)?.attached_to_card_id ?? null) chain.push(at)
        const mine = [child, ...cardsUnder(child.id, cards)]
        const carriesRecord = !mine.every(({ kind }) => movesInDay(kind))
        if (attachRefusal(child, parent, { parentChain: chain, day: living, asked: undo === null ? 'whole' : 'undo', carriesRecord }) !== null) continue
        replace({ ...child, attached_to_card_id: parent.id })
        if (undo === null || !carriesRecord) continue
        // A detach undone: a record it brings back goes up the list, as by a drop — never past one that was after it.
        const after = records(livingOf(cards))
        const isMine = (id: string): boolean => mine.some((some) => some.id === id)
        const passed = before.flatMap((id, at) => (isMine(id) ? before.slice(at + 1).filter((other) => !isMine(other) && after.indexOf(other) < after.indexOf(id)) : []))
        expect(passed, `${where}: drawn later by an undo`).toEqual([])
        count.rehung += 1
        continue
      } else if (turn < 0.78) {
        if (one.attached_to_card_id !== null) taken = { id: one.id, from: one.attached_to_card_id }
        replace({ ...one, attached_to_card_id: null })
        continue
      } else if (turn < 0.86) {
        const binned = cards.filter((some) => some.deleted_at !== null)
        const back = random() < 0.5 ? undefined : pick(binned)
        replace(back === undefined ? { ...one, deleted_at: `${DAY}T15:00:00+03:30` } : { ...back, deleted_at: null })
        continue
      } else if (turn < 0.93) {
        replace(placed({ ...one, occurred_at: `${DAY}T${timeOf(Math.floor(random() * 40))}:00+03:30` }, null)) // his own edit of its time lets the place go
        continue
      } else {
        if (cards.length < 40) cards = [...cards, fresh()] // one MetaTrader recorded, or he wrote
        continue
      }

      // A move or a put-back: what MetaTrader wrote is drawn in the order it was — the bin's cards back among them or not.
      expect(records(livingOf(cards)), `${where}: the record was rearranged`).toEqual(before)
      expect(records(cards), `${where}: the record was rearranged, once the bin comes back`).toEqual(binTooBefore)
      for (const moved of cards.filter((some) => some.moved_to_index !== null)) {
        expect(Number.isInteger(moved.moved_to_index), `${where}: a whole number`).toBe(false)
        expect(movesInDay(moved.kind), `${where}: a place on a kind that does not move`).toBe(true)
        const key = feedKey(moved)
        expect(cards.filter((some) => some.id !== moved.id).map(feedKey).some((other) => other.at === key.at && other.index === key.index), `${where}: two cards on one place`).toBe(false)
      }
      expect(inFeedOrder(livingOf(cards)).length, where).toBe(livingOf(cards).length)
    }
    return count
  }

  it('what MetaTrader wrote keeps its order, the card lands in its gap, the undo is exact, and no place is shared or whole', () => {
    const counts = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => walk(seed, 500))
    // The walk really moves and undoes: a rule that refused everything would pass every line above.
    expect(counts.reduce((sum, { moved }) => sum + moved, 0)).toBeGreaterThan(400)
    expect(counts.reduce((sum, { undone }) => sum + undone, 0)).toBeGreaterThan(50)
    expect(counts.reduce((sum, { rehung }) => sum + rehung, 0)).toBeGreaterThan(5)
  }, 60_000)
})
