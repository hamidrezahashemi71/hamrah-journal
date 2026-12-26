import { describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../../shared/schemas/guard-settings.ts'
import { makeCardOfKind, testId } from '../../test-support/fixtures.ts'
import type { DayExport } from '../day-export/markdown.ts'
import { contextPack, PACK_CARDS, type ContextPackInput } from './context-pack.ts'

/**
 * The pack's own text (AI-1A item 1, D-800). That it holds today and only today is the reader's to prove — the
 * integration test `server/ai/ai-routes.integration.test.ts` writes yesterday's and tomorrow's cards and finds neither.
 *
 * Red-proofs, each against this file alone: `slice(-PACK_CARDS)` dropped; `images: {}` dropped — each turned a case red.
 */
const ACCOUNT = testId('account')
const DAY = '2026-10-28'
const at = (minute: number): string => `${DAY}T${String(9 + Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}:00+03:30`

const plan = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, occurred_at: at(5), symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 234510, stop_price_scaled: 233805, target_price_scaled: 236000, body: 'پلن صبح' })
const notes = Array.from({ length: 12 }, (_, index) => makeCardOfKind(ACCOUNT, CARD_KINDS.NOTE, { day: DAY, occurred_at: at(10 + index), body: `note ${String(index + 1)}` }))

const dayExport: DayExport = {
  day: DAY, accountName: 'FeneFX', maskedLogin: '…6938', currency: 'USD', cards: [plan, ...notes], plans: [], images: { [notes[11]?.id ?? '']: ['chart-1.png'] },
  priceScaleOf: (symbol) => (symbol === 'XAUUSD' ? 100 : null), setups: [], namedAfterClose: new Set(), contexts: [], moods: [], news: { state: 'unknown' }, moves: {}, tags: {}, revisions: {}, liveEvents: {}, stamps: {},
  localTime: (instant) => instant.slice(11, 16), dayEnd: null, missedIds: new Set(), review: null, snapshot: null, changedAfterReview: false, thread: [], conditions: [],
}

const pack = (changed: Partial<ContextPackInput> = {}): string => contextPack({
  day: DAY, accountName: 'FeneFX', currency: 'USD', localNow: '08:40', gate: 'MORNING', alert: null,
  settings: { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1020, max_trades_per_day: 2 },
  live: { trades: { n: 0, max: 2 }, dayPnlMinor: 0, balanceAtDayStartMinor: 1_000_000, budgetMinor: 20_000 },
  export: dayExport,
  ...changed,
})

describe('the context pack', () => {
  it('names the gate, the rules in force and what the guard measured', () => {
    const text = pack()
    expect(text).toContain('- Gate: MORNING')
    expect(text).toContain('- Allowed hours: 09:30–17:00 his local time.')
    expect(text).toContain('- Most trades a day: 2.')
    expect(text).toContain('- Trades today: 0 of at most 2.')
    expect(text).toContain('balance at day start: 10000.00 USD')
  })

  it("lists today's plans as the day's confirmed levels, at the instrument's scale", () => {
    expect(pack()).toContain("## Today's levels\n\nFrom today's #plans (n=1) — the day's confirmed levels:\n\n- 09:05 XAUUSD LONG: entry 2345.10, stop 2338.05, target 2360.00\n")
    expect(pack({ export: { ...dayExport, cards: notes } })).toContain('None: no #plan today, so there is no confirmed level')
  })

  /** PLAN-PARTS-2 (D-1244). Red-proof, this file alone: the halves not asked — the first target stood as the plan's only level. */
  it('says both targets of a two-target plan, each with its lots', () => {
    const two = { ...plan, target2_price_scaled: 237_500, part1_lots_hundredths: 9, volume_lots_hundredths: 17 }
    expect(pack({ export: { ...dayExport, cards: [two, ...notes] } })).toContain('- 09:05 XAUUSD LONG: entry 2345.10, stop 2338.05, two targets: first half 0.09 lots at target 2360.00, second half 0.08 lots at target 2375.00\n')
  })

  it('carries the last 10 cards of day.md, and names no image and no package file', () => {
    const text = pack()
    expect(text).toContain(`(${String(PACK_CARDS)} of 13 cards)`)
    expect(text).toContain('note 12')
    expect(text).toContain('note 3\n')
    expect(text).not.toContain('note 2\n')
    expect(text).not.toContain('پلن صبح')
    expect(text).not.toContain('images/')
    expect(text).not.toContain('## Files')
    expect(text).not.toContain('trades.csv')
  })

  /** NOTE-1B (D-975): each card's reference id beside its hashtag — what he types back as `#N-7K3QM`. */
  it('prints each card’s reference id beside it, as day.md does', () => {
    const text = pack()
    for (const note of notes.slice(-PACK_CARDS)) expect(text).toContain(`#note ${String(note.ref)}\n`)
    expect(notes.every((note) => /^N-[0-9A-HJKMNP-TV-Z]{5}$/.test(note.ref ?? ''))).toBe(true)
  })

  it('says plainly when the guard is not watching and the day has no card', () => {
    const text = pack({ live: null, export: null })
    expect(text).toContain('Not measured: the guard is not watching this account now.')
    expect(text).toContain('No cards yet today.')
  })

  it('in ALERT, names the plan the price fired on', () => {
    const text = pack({ gate: 'ALERT', alert: { plan, firedAt: '11:02' } })
    expect(text).toContain('- The alert fired at 11:02 on this plan:\n- 09:05 XAUUSD LONG: entry 2345.10')
  })

  it('leaves the day’s «گفت‌وگو» out — it goes with every question as its own turns, never twice (AI-1C)', () => {
    const thread = [{ role: 'USER' as const, body: 'سؤال صبح', gate: 'MORNING' as const, outcome: null, created_at: at(1) }]
    expect(pack({ export: { ...dayExport, thread } })).not.toContain('سؤال صبح')
  })
})
