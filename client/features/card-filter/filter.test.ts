import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import { baselineReady, EMPTY_FILTER, filterDay, isFilterOn, onlyChoice, signatureOf, signatureUnder, type CardFilter } from './filter.ts'

/**
 * **The day's filter, as a truth table** (FIELD-1D, D-598): OR within a group, AND across groups — kind × tag × ★, with
 * «بدون برچسب» a choice of the tag group; a tag no longer offered matches nothing it is asked for; and a card he changed
 * in this view stays shown, faint, until the day or the filter changes (plan dialog Q3). A view aid only: it reads
 * what the day already holds and writes nothing.
 */
const card = (id: string, kind: Card['kind'], starred: 0 | 1 = 0, updated_at = '2026-10-18T10:00:00+03:30'): Card =>
  ({ id, kind, starred, updated_at }) as Card

const plan = card('plan', 'PLAN')
const trade = card('trade', 'TRADE', 1)
const note = card('note', 'NOTE')
const result = card('result', 'RESULT', 1)
const cards = [plan, trade, note, result]
const tags = { plan: ['news'], trade: ['news', 'aplus'], result: ['aplus'] }
const ACTIVE = ['news', 'aplus']

const shownIds = (filter: CardFilter, active = ACTIVE): string[] => filterDay(cards, tags, filter, active, null).shown.map((one) => one.card.id)
const f = (over: Partial<CardFilter>): CardFilter => ({ ...EMPTY_FILTER, ...over })

describe('filterDay', () => {
  it('shows every card with no filter, and says so', () => {
    expect(isFilterOn(EMPTY_FILTER)).toBe(false)
    expect(filterDay(cards, tags, EMPTY_FILTER, ACTIVE, null)).toMatchObject({ total: 4 })
    expect(shownIds(EMPTY_FILTER)).toEqual(['plan', 'trade', 'note', 'result'])
  })

  it('ORs within a group: two kinds, two tags, a tag or «بدون برچسب»', () => {
    expect(shownIds(f({ kinds: ['PLAN', 'NOTE'] }))).toEqual(['plan', 'note'])
    expect(shownIds(f({ tags: ['news'] }))).toEqual(['plan', 'trade'])
    expect(shownIds(f({ tags: ['news', 'aplus'] }))).toEqual(['plan', 'trade', 'result'])
    expect(shownIds(f({ untagged: true }))).toEqual(['note'])
    expect(shownIds(f({ tags: ['aplus'], untagged: true }))).toEqual(['trade', 'note', 'result'])
  })

  it('ANDs across groups: kind × tag × ★', () => {
    expect(shownIds(f({ starred: true }))).toEqual(['trade', 'result'])
    expect(shownIds(f({ kinds: ['TRADE', 'RESULT'], tags: ['news'] }))).toEqual(['trade'])
    expect(shownIds(f({ kinds: ['PLAN', 'TRADE'], starred: true }))).toEqual(['trade'])
    expect(shownIds(f({ tags: ['aplus'], starred: true, kinds: ['RESULT'] }))).toEqual(['result'])
    expect(shownIds(f({ untagged: true, starred: true }))).toEqual([])
  })

  it('lets a tag no longer offered (archived, or gone with a restore) match nothing — the rest of its group still counts', () => {
    expect(shownIds(f({ tags: ['news'] }), ['aplus'])).toEqual([])
    expect(shownIds(f({ tags: ['news', 'aplus'] }), ['aplus'])).toEqual(['trade', 'result'])
    expect(isFilterOn(f({ tags: ['news'] }))).toBe(true)
  })

  it('keeps a card he changed in this view shown, marked, and counted — until the baseline is taken again', () => {
    const baseline = new Map(cards.map((one) => [one.id, signatureOf(one, tags[one.id as keyof typeof tags] ?? [])]))
    const edited = { ...note, updated_at: '2026-10-18T11:00:00+03:30' }
    const created = card('new', 'NOTE')
    const now = [plan, trade, edited, result, created]
    const day = filterDay(now, tags, f({ kinds: ['TRADE'] }), ACTIVE, baseline)
    expect(day.shown.map((one) => [one.card.id, one.kept])).toEqual([['trade', false], ['note', true], ['new', true]])
    expect([day.shown.length, day.total]).toEqual([3, 5])
    // Tagged or starred in this view is a change too, though neither is a card edit.
    const restarred = filterDay([plan, { ...trade, starred: 0 }, note, result], { ...tags, plan: [] }, f({ starred: true }), ACTIVE, baseline)
    expect(restarred.shown.map((one) => [one.card.id, one.kept])).toEqual([['plan', true], ['trade', true], ['result', false]])
    // A card that still matches is just shown.
    expect(filterDay(now, tags, f({ kinds: ['NOTE'] }), ACTIVE, baseline).shown.every((one) => !one.kept)).toBe(true)
  })
})

/**
 * **«پلن‌های فعال»** (UX-11 item 9, D-1070; his answer: one choice): a card is an open plan when its id is in the page's
 * open-plans read — membership, never a kind test. One choice of the kinds' group, OR with the kinds, AND with the rest,
 * in the day's order.
 */
describe('«پلن‌های فعال»', () => {
  const second = card('plan-2', 'PLAN')
  const day = [plan, trade, second, note]
  const open = new Set(['plan-2', 'elsewhere'])
  const ids = (filter: CardFilter, openIds: ReadonlySet<string> = open): string[] => filterDay(day, tags, filter, ACTIVE, null, openIds).shown.map((one) => one.card.id)

  it('shows the open plans only — a plan that is not open is not one — and is a filter on', () => {
    expect(ids(f({ openPlans: true }))).toEqual(['plan-2'])
    expect(isFilterOn(f({ openPlans: true }))).toBe(true)
  })

  it('is one choice of the kinds group: OR with a kind, AND with a tag or ★, in the day order', () => {
    expect(ids(f({ openPlans: true, kinds: ['NOTE'] }))).toEqual(['plan-2', 'note'])
    expect(ids(f({ openPlans: true, kinds: ['TRADE'] }))).toEqual(['trade', 'plan-2'])
    expect(ids(f({ openPlans: true, tags: ['news'] }))).toEqual([])
    expect(filterDay(day, { ...tags, 'plan-2': ['news'] }, f({ openPlans: true, tags: ['news'] }), ACTIVE, null, open).shown.map((one) => one.card.id)).toEqual(['plan-2'])
  })

  it('shows nothing while the open plans are not read — and asks nothing of them while it is off', () => {
    expect(ids(f({ openPlans: true }), new Set())).toEqual([])
    expect(filterDay(day, tags, f({ kinds: ['PLAN'] }), ACTIVE, null).shown.map((one) => one.card.id)).toEqual(['plan', 'plan-2'])
  })

  it('keeps a plan he just let go of shown, marked — open-ness counted only while it is asked', () => {
    const asked = f({ openPlans: true })
    const baseline = new Map(day.map((one) => [one.id, signatureUnder(one, tags[one.id as keyof typeof tags] ?? [], asked, open)]))
    const later = filterDay(day, tags, asked, ACTIVE, baseline, new Set(['elsewhere']))
    expect(later.shown.map((one) => [one.card.id, one.kept])).toEqual([['plan-2', true]])
    // Filtering notes, the open plans arriving (or leaving) changes no card's signature: nothing is kept for it.
    const notes = f({ kinds: ['NOTE'] })
    const before = new Map(day.map((one) => [one.id, signatureUnder(one, tags[one.id as keyof typeof tags] ?? [], notes, new Set())]))
    expect(filterDay(day, tags, notes, ACTIVE, before, open).shown.map((one) => [one.card.id, one.kept])).toEqual([['note', false]])
    expect(signatureUnder(second, [], notes, open)).toBe(signatureOf(second, []))
  })
})

/** The baseline waits for the open plans' read while «پلن‌های فعال» is asked — and for nothing else (the review's finding). */
describe('baselineReady', () => {
  it('waits — only while open plans are asked — for their read', () => {
    expect(baselineReady(EMPTY_FILTER, null)).toBe(true)
    expect(baselineReady(f({ kinds: ['NOTE'] }), null)).toBe(true)
    expect(baselineReady(f({ openPlans: true }), null)).toBe(false)
    expect(baselineReady(f({ openPlans: true }), new Set())).toBe(true)
  })
})

/** A choice's name keeps that choice alone (UX-11 item 10, ruled (c)): every other tick of every group cleared. */
describe('onlyChoice', () => {
  it('keeps one choice of each kind of group, and nothing else', () => {
    expect(onlyChoice({ of: 'kinds', id: 'NOTE' })).toEqual({ ...EMPTY_FILTER, kinds: ['NOTE'] })
    expect(onlyChoice({ of: 'tags', id: 'news' })).toEqual({ ...EMPTY_FILTER, tags: ['news'] })
    expect(onlyChoice({ of: 'openPlans' })).toEqual({ ...EMPTY_FILTER, openPlans: true })
    expect(onlyChoice({ of: 'untagged' })).toEqual({ ...EMPTY_FILTER, untagged: true })
    expect(onlyChoice({ of: 'starred' })).toEqual({ ...EMPTY_FILTER, starred: true })
  })
})
