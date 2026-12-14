import { describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import { feedThreads } from '../../../shared/feed-move/order.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { CardRevision } from '../../../shared/schemas/card-revision.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'
import { makeCardOfKind, makeTradeCard, testId } from '../../test-support/fixtures.ts'
import { eveningPack } from '../ai/evening-pack.ts'
import { dayFacts } from '../day-review/facts.ts'
import { isTrade, type DayReviewInput } from '../day-review/input.ts'
import { dayMarkdown, type DayExport } from './markdown.ts'

/**
 * **`day.md` carries an attach as STRUCTURE** (LIVE-1 AMENDMENT A, ruling 5c) — a child's whole section a quote inside
 * its parent's, in the feed's own order — and **a #live with its event** (it enters the AI export and, through the
 * evening pack, the day review: the owner's ruling of 2026-11-02 14:35). Worked by hand. Red-proofs, each against this
 * file alone: the sections written flat (the structure case red); the values left out of a #live's lines (its case red);
 * the draft mark dropped (its case red); the cards read in the list's order (the moved card's case red).
 */
const ACCOUNT = testId('account')
const DAY = '2026-11-02'
const at = (clock: string): string => `${DAY}T${clock}:00+03:30`

const trade = makeTradeCard(ACCOUNT, { day: DAY, occurred_at: at('13:30'), sort_index: 0, body: 'Long from the sweep.' })
const result = makeCardOfKind(ACCOUNT, CARD_KINDS.NOTE, { day: DAY, occurred_at: at('13:50'), sort_index: 1, timeframe: null, body: 'Coffee.' })
const live = makeCardOfKind(ACCOUNT, CARD_KINDS.LIVE, { day: DAY, occurred_at: at('14:21'), sort_index: 2, body: 'مارکت یک کف بالاتر ساخت', live_of_card_id: trade.id, attached_to_card_id: trade.id, live_revision_id: 12 })
const note = makeCardOfKind(ACCOUNT, CARD_KINDS.NOTE, { day: DAY, occurred_at: at('14:40'), sort_index: 3, timeframe: null, body: 'Held my nerve.', attached_to_card_id: live.id })
const cards: Card[] = [trade, result, live, note]
const EVENT: LiveEvent = { at: '2026-11-02T10:51:00Z', changes: [{ field: 'risk_pct_bp', from: 100, to: 50 }], images: [], removed: [{ path: '2026/11/x.png', name: 'chart.png' }], trade: { id: trade.id, day: DAY, occurred_at: trade.occurred_at, symbol: 'XAUUSD' } }

const base: DayExport = {
  day: DAY, accountName: 'Alpari-25K', maskedLogin: '…8766', currency: 'USD', cards, plans: [], images: {},
  priceScaleOf: (symbol) => (symbol === 'XAUUSD' ? 100 : null), setups: [], namedAfterClose: new Set(), contexts: [], moods: [], news: { state: 'unknown' }, moves: {}, tags: {},
  revisions: {}, liveEvents: { [live.id]: EVENT }, stamps: {}, localTime: (instant) => instant.slice(11, 16), dayEnd: null, missedIds: new Set(),
  review: null, snapshot: null, changedAfterReview: false, thread: [], conditions: [],
}
const cardsSection = (text: string): string => text.slice(text.indexOf('## Cards'), text.indexOf('\n## Files'))
/** A card's reference id, as its heading prints it after the hashtag (NOTE-1B, D-975). */
const ref = (card: Card): string => card.ref ?? '(none)'

describe('day.md — the day as the feed draws it', () => {
  it('writes each card, then the cards drawn under it as a quote inside it, a quote deeper per level', () => {
    const lines = cardsSection(dayMarkdown(base)).split('\n')
    const headings = lines.filter((line) => /^(> )*### /.test(line))
    expect(headings).toEqual([`### 13:30 #trade ${ref(trade)}`, `> ### 14:21 #live ${ref(live)} (draft)`, `> > ### 14:40 #note ${ref(note)}`, `### 13:50 #note ${ref(result)}`])
    expect(lines).toContain('> > Held my nerve.')
    expect(lines).toContain('>')
  })

  it('writes a #live’s event with its values — it is the annotation — and names a screenshot deleted since', () => {
    const lines = cardsSection(dayMarkdown(base)).split('\n')
    expect(lines).toContain('> - ریسک %: 1.00% → 0.50%')
    expect(lines).toContain('> - تصویر حذف شد: chart.png')
    expect(lines).toContain('> مارکت یک کف بالاتر ساخت')
  })

  it('drops "(draft)" once he has saved it, and names the trade of a #live filed on another day', () => {
    const touched: CardRevision = { id: 99, card_id: live.id, at: '2026-11-02T11:30:00Z', actor: 'owner', changes: [{ field: 'body', from: '', to: 'x' }], images_added: [], images_removed: [], seq: 1, batch_id: null, batch_role: null }
    const overnight: DayExport = { ...base, cards: [live], liveEvents: { [live.id]: { ...EVENT, trade: { id: trade.id, day: '2026-11-01', occurred_at: '2026-11-01T22:10:00+03:30', symbol: 'XAUUSD' } } }, revisions: { [live.id]: [touched] } }
    const lines = cardsSection(dayMarkdown(overnight)).split('\n')
    expect(lines).toContain(`### 14:21 #live ${ref(live)}`)
    expect(lines).toContain('- Of its trade of 2026-11-01 22:10')
  })

  it('writes a day with nothing drawn under anything exactly as before — every card a heading of its own, nothing quoted', () => {
    const flat = cards.map((card) => ({ ...card, attached_to_card_id: null }))
    const section = cardsSection(dayMarkdown({ ...base, cards: flat }))
    expect(section.split('\n').filter((line) => line.startsWith('>'))).toEqual([])
    expect(section.split('\n').filter((line) => line.startsWith('### '))).toEqual([`### 13:30 #trade ${ref(trade)}`, `### 13:50 #note ${ref(result)}`, `### 14:21 #live ${ref(live)} (draft)`, `### 14:40 #note ${ref(note)}`])
  })
})

describe('day.md — a card he moved in the list (FEED-MOVE-1, D-1180)', () => {
  // The file is what an AI judges him by: was the analysis before the plan? The time answers, never his reading order.
  it('is written where its time puts it: byte for byte the day before the move', () => {
    const place = { moved_to_at: '2026-11-02T10:00:00.000Z', moved_to_index: -0.5 } // the trade's instant, before the trade
    const moved = cards.map((card) => (card.id === result.id ? { ...card, ...place } : card))
    expect(feedThreads(moved, 'oldest')[0]?.card.id, 'the list draws it first').toBe(result.id)
    expect(dayMarkdown({ ...base, cards: moved })).toBe(dayMarkdown(base))
  })
})

describe('the evening pack — how a #live reaches the day review', () => {
  it('carries the #live under its trade, as the day draws it', () => {
    const input: DayReviewInput = {
      day: DAY, cards, settling: [], recorded: [trade], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
      setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null },
      contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: { ...NO_STAMP_INPUT, trades: cards.filter(isTrade) }, dayEnd: null,
    }
    const pack = eveningPack({ export: base, facts: dayFacts(input), endedAt: '17:10' })
    expect(pack.text).toContain(`### 13:30 #trade ${ref(trade)}`)
    expect(pack.text).toContain(`> ### 14:21 #live ${ref(live)} (draft)`)
    expect(pack.text).toContain('> مارکت یک کف بالاتر ساخت')
  })
})
