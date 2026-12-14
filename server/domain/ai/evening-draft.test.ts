import { describe, expect, it } from 'vitest'

import { eveningDraftBody, parseEveningDraft } from '../../../shared/ai/evening.ts'
import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'
import { makeCardOfKind, makeResultCard, makeTradeCard, testId } from '../../test-support/fixtures.ts'
import type { DayExport } from '../day-export/markdown.ts'
import { dayFacts } from '../day-review/facts.ts'
import { isTrade, type DayReviewInput } from '../day-review/input.ts'
import { judgeEveningAnswer } from './evening-draft.ts'
import { eveningPack } from './evening-pack.ts'
import { figuresOf, measuredFiguresOf } from './figures.ts'

/**
 * **The evening judge on the 2026-10-20 day** (AI-1C, D-827; scope-warden's condition: pinned before any client work).
 * The day's shape as GREEN-1's owner check names it: a first trade with no plan stopped at 15:16 for −1180.87 USD, a
 * second from a plan written 6 minutes before its 15:21 fill, then a plan he marked «از دست رفت». A faithful draft —
 * every figure copied from the pack — is accepted; the same draft with one figure the pack does not print is refused,
 * naming it. No tolerance and no small-number exemption.
 *
 * Red-proofs, each against this file alone: the `known.has` check removed (the invented figure passed); the plans'
 * lines left out of `linesOf` (a figure hidden in a plan line passed); the open-trade rule removed; the judge reading
 * `pack.text` for `pack.measured` (Claude's earlier «63» passed); `measuredFiguresOf` keeping ids (a UUID's digits passed).
 */
const ACCOUNT = testId('account')
const DAY = '2026-10-20'
const at = (clock: string): string => `${DAY}T${clock}:00+03:30`

const plan = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, occurred_at: at('15:15'), symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 433_710, stop_price_scaled: 434_210, target_price_scaled: 432_210 })
const missed = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, occurred_at: at('16:40'), symbol: 'XAUUSD', direction: 'LONG', missed_at: `${DAY}T13:20:00.000Z`, hypo_outcome: 'TARGET', hypo_at: `${DAY}T14:05:00.000Z` })
const first = makeTradeCard(ACCOUNT, { day: DAY, occurred_at: at('15:00'), symbol: 'XAUUSD', direction: 'SHORT' })
const stopped = makeResultCard(ACCOUNT, { day: DAY, occurred_at: at('15:16'), settles_card_id: first.id, loss_minor: 118_087, exit_why: 'STOP' })
const second = makeTradeCard(ACCOUNT, { day: DAY, occurred_at: at('15:21'), symbol: 'XAUUSD', direction: 'SHORT', from_plan_card_id: plan.id })
const cards: Card[] = [first, plan, stopped, second, missed]

const input: DayReviewInput = {
  day: DAY, cards, settling: [stopped], recorded: [first, second], recordedSettling: [stopped], firstLegs: [], linkedPlans: [plan], analyses: [], members: [], closedPlanIds: [],
  setups: [], instruments: [], aiSources: [], alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null },
  contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: { ...NO_STAMP_INPUT, trades: cards.filter(isTrade) }, dayEnd: null,
}
const dayExport: DayExport = {
  day: DAY, accountName: 'FeneFX', maskedLogin: '…6938', currency: 'USD', cards, plans: [plan], images: {},
  priceScaleOf: (symbol) => (symbol === 'XAUUSD' ? 100 : null), setups: [], namedAfterClose: new Set(), contexts: [], moods: [], news: { state: 'unknown' }, moves: {}, tags: {}, revisions: {}, liveEvents: {}, stamps: {},
  localTime: (instant) => instant.slice(11, 16), dayEnd: null, missedIds: new Set([missed.id]), review: null, snapshot: null, changedAfterReview: false,
  thread: [{ role: 'USER', body: 'ورود دوم درست بود؟', gate: 'ANY', outcome: null, created_at: at('15:40') }],
  conditions: [],
}
const pack = eveningPack({ export: dayExport, facts: dayFacts(input), endedAt: '17:10' })

const answer = (over: Record<string, unknown> = {}): string => `\`\`\`evening\n${JSON.stringify({
  best: 'معاملهٔ دوم از پلن بود؛ پلن 15:15 نوشته شد و ورود 15:21.',
  mistake: 'ورود 15:00 بدون پلن بود و با 1180.87 USD زیان بسته شد.',
  tomorrow: 'هر ورود با پلنی که دست‌کم چند دقیقه قبل نوشته شده.',
  trades: [{ ref: 'T1', exit_why: 'STOP', mistakes: ['ENTERED_EARLY'] }, { ref: 'T2', exit_why: null, mistakes: [] }],
  plans: [{ ref: 'P1', line: 'از دست رفت؛ تا هدف می‌رفت.' }],
  ...over,
})}\n\`\`\``

describe('the evening pack of 2026-10-20', () => {
  it('names each trade and each plan not acted on by a ref, with what the journal holds for it', () => {
    expect(pack.trades.map((trade) => [trade.ref, trade.card.id, trade.closing?.id ?? null])).toEqual([['T1', first.id, stopped.id], ['T2', second.id, null]])
    expect(pack.plans.map((one) => [one.ref, one.card.id, one.state])).toEqual([['P1', missed.id, 'missed']])
    expect(pack.text).toContain('- `T1` — 15:00 XAUUSD SHORT: his exit reason STOP; mistake tags none.')
    expect(pack.text).toContain('- `T2` — 15:21 XAUUSD SHORT: still open — propose no exit reason (null)')
    expect(pack.text).toContain('- `P1` — 16:40 XAUUSD LONG: missed — verdict: would have reached its target.')
  })

  it('states the counts, the facts computed now and the day’s «گفت‌وگو»', () => {
    expect(pack.text).toContain('- Trades: 2; closed: 1.')
    expect(pack.text).toContain('- Plans written: 2; not acted on: 1; marked missed: 1.')
    expect(pack.text).toContain('## Computed facts (computed now, not frozen — no review is saved yet)')
    expect(pack.text).toContain('-1180.87 USD')
    expect(pack.text).toContain('## «گفت‌وگو» (messages n=1)\n\n### 15:40, ANY — his question\n\nورود دوم درست بود؟')
    expect(pack.text).not.toContain('## Files')
  })
})

describe('the evening judge', () => {
  it('accepts a faithful draft, and keeps it with the cards’ ids in place of the refs', () => {
    const verdict = judgeEveningAnswer(answer(), pack)
    expect(verdict).toEqual({
      ok: true,
      draft: {
        best: 'معاملهٔ دوم از پلن بود؛ پلن 15:15 نوشته شد و ورود 15:21.',
        mistake: 'ورود 15:00 بدون پلن بود و با 1180.87 USD زیان بسته شد.',
        tomorrow: 'هر ورود با پلنی که دست‌کم چند دقیقه قبل نوشته شده.',
        trades: [{ card_id: first.id, exit_why: 'STOP', mistakes: ['ENTERED_EARLY'] }, { card_id: second.id, exit_why: null, mistakes: [] }],
        plans: [{ card_id: missed.id, line: 'از دست رفت؛ تا هدف می‌رفت.' }],
      },
    })
    if (verdict.ok) expect(parseEveningDraft(eveningDraftBody(verdict.draft))).toEqual(verdict.draft)
  })

  it('reads Persian digits as Latin, and keeps them Latin', () => {
    const verdict = judgeEveningAnswer(answer({ mistake: 'ورود ۱۵:۰۰ بدون پلن بود.' }), pack)
    expect(verdict.ok && verdict.draft.mistake).toBe('ورود 15:00 بدون پلن بود.')
  })

  it.each([
    ['a loss the pack does not print', { mistake: 'ورود بدون پلن با 1180.80 USD زیان.' }, '1180.8'],
    ['a small count the pack does not hold', { best: 'سه ورود از پلن بود: 7 دقیقه صبر.' }, '7'],
    ['a figure in Persian digits', { tomorrow: 'حداکثر ۴۴ دقیقه صبر.' }, '44'],
    ['a figure hidden in a plan line', { plans: [{ ref: 'P1', line: 'تا 4399.10 می‌رفت.' }] }, '4399.1'],
  ])('refuses %s, naming the figure', (_case, over, figure) => {
    expect(figuresOf(pack.text)).not.toContain(figure)
    expect(judgeEveningAnswer(answer(over), pack)).toEqual({ ok: false, reason: 'INVENTED', figure })
  })

  /**
   * `data-integrity-reviewer` M1: the thread is sent, but Claude's own earlier answers — a kept draft's JSON with its
   * cards' ids among them — are not measurements. A figure only they hold is refused; his own question's is not.
   */
  it('refuses a figure only Claude’s earlier answer or an id holds — and takes one his question holds', () => {
    const thread = [
      ...dayExport.thread,
      { role: 'USER' as const, body: 'صبر 52 دقیقه بود؟', gate: 'ANY' as const, outcome: null, created_at: at('16:00') },
      { role: 'AI' as const, body: 'حدود 63 دقیقه. کارت 3f2a8c71-1b2e-4d5f-9a0b-27c4e6d81f35', gate: 'ANY' as const, outcome: 'ANSWERED' as const, created_at: at('16:01') },
    ]
    const asked = eveningPack({ export: { ...dayExport, thread }, facts: dayFacts(input), endedAt: '17:10' })
    expect(asked.text).toContain('حدود 63 دقیقه')
    for (const figure of ['63', '71']) expect(figuresOf(asked.measured.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ''))).not.toContain(figure)
    expect(judgeEveningAnswer(answer({ best: 'صبر 63 دقیقه' }), asked)).toEqual({ ok: false, reason: 'INVENTED', figure: '63' })
    expect(judgeEveningAnswer(answer({ best: 'زیان 71' }), asked)).toEqual({ ok: false, reason: 'INVENTED', figure: '71' })
    expect(judgeEveningAnswer(answer({ best: 'صبر 52 دقیقه' }), asked).ok).toBe(true)
  })

  it.each([
    ['a trade the pack has not', { trades: [{ ref: 'T3', exit_why: null, mistakes: [] }] }],
    ['a trade twice', { trades: [{ ref: 'T1', exit_why: 'STOP', mistakes: [] }, { ref: 'T1', exit_why: 'FEAR', mistakes: [] }] }],
    ['a close reason for a trade still open', { trades: [{ ref: 'T2', exit_why: 'FEAR', mistakes: [] }] }],
    ['a plan the pack has not', { plans: [{ ref: 'P2', line: 'نامعلوم' }] }],
  ])('refuses %s', (_case, over) => {
    expect(judgeEveningAnswer(answer(over), pack)).toEqual({ ok: false, reason: 'REFS' })
  })

  it.each([
    ['no block', 'یک مرور بدون بلوک.'],
    ['a tag outside the registry', answer({ trades: [{ ref: 'T1', exit_why: 'STOP', mistakes: ['GREEDY'] }] })],
    ['a reason outside the nine', answer({ trades: [{ ref: 'T1', exit_why: 'PANIC', mistakes: [] }] })],
    ['an answer of two lines', answer({ best: 'یک\nدو' })],
    ['an answer over 120 characters', answer({ best: 'ب'.repeat(121) })],
  ])('refuses %s as unreadable', (_case, text) => {
    expect(judgeEveningAnswer(text, pack)).toEqual({ ok: false, reason: 'UNREADABLE' })
  })
})

describe('a figure, read one way', () => {
  it('is a date, a clock time or a number — separators dropped, one spelling', () => {
    expect(figuresOf('2026-10-20 ساعت 9:05، زیان 1,180.870 و 05 دقیقه، ۲٫۵۰R، 40%')).toEqual(['2026-10-20', '09:05', '1180.87', '5', '2.5', '40'])
  })

  it('as measured, holds nothing of a row’s id or a build’s commit', () => {
    expect(measuredFiguresOf(`Snapshot \`3f2a8c71-1b2e-4d5f-9a0b-27c4e6d81f35\`, app \`${'a1'.repeat(20)}\`, net 12.40`)).toEqual(['12.4'])
  })
})
