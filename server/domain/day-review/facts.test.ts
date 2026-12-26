import { describe, expect, it } from 'vitest'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { AlertEvent } from '../../../shared/schemas/alert-event.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { DayFactsSchema, StoredDayFactsSchema } from '../../../shared/schemas/day-review.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import { INSTANT, makeCardOfKind, makeResultCard, makeTradeCard, testId } from '../../test-support/fixtures.ts'
import { dayFacts, factsDiffer } from './facts.ts'
import type { DayReviewInput } from './input.ts'
import { planOutcome } from './plans.ts'
import { checklistState } from './trades.ts'
import { withoutV9 } from '../../test-support/older-facts.ts'

const ACCOUNT = testId('account')
const DAY = '2026-10-12'
const GOLD = { account_id: ACCOUNT, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

const setup = (id: string, items: readonly string[]): Setup => ({
  id, name: 'SP2L', version: '1.0', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, retired_at: null, created_at: INSTANT, updated_at: INSTANT,
  checklist: items.map((item_id) => ({ item_id, wording: `item ${item_id}` })),
})

/** A day with nothing in it and nothing logged: every list empty, no hours set. */
const input = (over: Partial<DayReviewInput> = {}): DayReviewInput => ({
  day: DAY, cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [],
  closedPlanIds: [], setups: [setup('SP2L@1.0', ['1', '2'])], instruments: [GOLD] as unknown as DayReviewInput['instruments'], aiSources: [],
  alerts: [], lock: null, settings: { allowed_from_minute: null, allowed_to_minute: null }, contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: NO_STAMP_INPUT, dayEnd: null, ...over,
})

const trade = (over: Partial<Card> = {}): Card => makeTradeCard(ACCOUNT, { day: DAY, ...over })
const plan = (over: Partial<Card> = {}): Card => makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, ...over })
const analysis = (over: Partial<Card> = {}): Card => makeCardOfKind(ACCOUNT, CARD_KINDS.ANALYSIS, { day: DAY, ...over })
const closing = (settles: Card, over: Partial<Card> = {}): Card => makeResultCard(ACCOUNT, { day: DAY, settles_card_id: settles.id, ...over })

const alert = (rule: string, brokerTime: string, measured: AlertEvent['measured'] = {}, level: AlertEvent['level'] = 2): AlertEvent => ({
  id: testId('alert'), account_id: ACCOUNT, rule, level, subject: '', step: 0, broker_day: DAY, broker_time: brokerTime, day: DAY,
  occurred_at: INSTANT, measured,
})

describe('a day’s facts', () => {
  it('are a legal snapshot for a day with nothing in it — and say nothing was measured, never zero', () => {
    const facts = dayFacts(input())
    expect(DayFactsSchema.parse(facts)).toEqual(facts)
    expect(facts.trades).toEqual({ n: 0, closed_n: 0, net_minor: null, r_sum_hundredths: null, r_n: 0, rows: [] })
    expect(facts.risk).toEqual({
      profit_lock: null, alerts_n: 0, alerts: [], balance_at_day_start_minor: null, daily_budget_minor: null,
      budget_used_max_minor: null, open_risk_max_minor: null,
    })
    expect(facts.time).toEqual({ window: null, inside_n: 0, outside_n: 0 })
  })

  /**
   * The fixture's position is a real fill: long 4394.12, stop 4389.41, 0.02 lot of gold at 100.00 USD a lot per 1.00 —
   * 4.71 × 0.02 × 100.00 = 9.42 USD at risk. A loss of 9.42 is −1.00 R; a profit of 18.84 is +2.00 R.
   */
  it('give each position the net and R its card shows, and sum only what exists — an open trade adds no zero', () => {
    const lost = trade()
    const won = trade()
    const open = trade()
    const noStop = trade({ stop_price_scaled: null, target_price_scaled: null })
    const { trades } = dayFacts(input({
      cards: [lost, won, open, noStop],
      settling: [closing(lost, { loss_minor: 942 }), closing(won, { profit_minor: 1884 }), closing(noStop, { profit_minor: 500 })],
    }))

    expect(trades.rows.map((row) => [row.state, row.net_minor, row.r_hundredths])).toEqual([
      ['closed', -942, -100], ['closed', 1884, 200], ['open', null, null], ['closed', 500, null],
    ])
    expect(trades).toMatchObject({ n: 4, closed_n: 3, net_minor: 1442, r_sum_hundredths: 100, r_n: 2 })
  })

  it('count the process over the trades, with "not answered" its own count and a leg under leg 1’s setup', () => {
    const first = trade({ mt5_ticket: 'DEAL:70', pyramid_id: 'DEAL:70', leg_index: 1, setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 2: 'YES' }, plan_adherence: 'YES' })
    const leg = trade({ mt5_ticket: 'DEAL:71', pyramid_id: 'DEAL:70', leg_index: 2, plan_adherence: 'PARTLY', mistake_tags: ['CHASED'], body: '  ' })
    const untagged = trade({ plan_adherence: null })
    const { trades, process } = dayFacts(input({ cards: [first, leg, untagged], firstLegs: [first] }))

    expect(trades.rows.map((row) => [row.setup_id, row.setup_inherited, row.checklist])).toEqual([
      ['SP2L@1.0', false, 'complete'], ['SP2L@1.0', true, 'unanswered'], [null, false, 'none'],
    ])
    expect(process).toEqual({
      n: 3, setup_named_n: 2,
      checklist: { complete: 1, incomplete: 0, unanswered: 1, none: 1 },
      adherence: { yes: 1, partly: 1, no: 0, unanswered: 1 },
      mistakes: [{ tag: 'CHASED', n: 1 }],
      without_reason_n: 1,
    })
  })

  it('read a checklist as complete only when every item is yes; one no is incomplete; a blank is not a no', () => {
    expect(checklistState(['1', '2'], { 1: 'YES', 2: 'YES' })).toBe('complete')
    expect(checklistState(['1', '2'], { 1: 'NO' })).toBe('incomplete')
    expect(checklistState(['1', '2'], { 1: 'YES' })).toBe('unanswered')
    expect(checklistState(['1', '2'], null)).toBe('unanswered')
    expect(checklistState([], null)).toBe('none')
  })

  it('take the risk block from what the guard logged, and nothing else', () => {
    const { risk } = dayFacts(input({
      lock: { account_id: ACCOUNT, broker_day: DAY, trigger_day_pnl_minor: 150_000, peak_day_pnl_minor: 210_000, peak_broker_time: `${DAY}T15:00:00`, last_day_pnl_minor: 180_000, last_broker_time: `${DAY}T23:59:00` },
      alerts: [
        alert('R15', `${DAY}T00:00:05`, { budget_minor: 200_000, balance_at_day_start_minor: 10_000_000 }, 1),
        alert('R9', `${DAY}T14:00:00`, { budget_minor: 200_000, used_minor: 160_000, open_risk_minor: 90_000 }),
        alert('R13a', `${DAY}T22:21:00`, { secured_minor: 1 }),
        alert('R13a', `${DAY}T22:22:00`, { secured_minor: 1 }),
        alert('R9', `${DAY}T23:00:00`, { budget_minor: 200_000, used_minor: 210_000, open_risk_minor: 40_000 }),
      ],
    }))

    expect(risk.profit_lock).toEqual({ trigger_day_pnl_minor: 150_000, peak_day_pnl_minor: 210_000, last_day_pnl_minor: 180_000 })
    expect(risk.alerts_n).toBe(5)
    expect(risk.alerts).toEqual([
      { rule: 'R15', level: 1, n: 1, first_broker_time: `${DAY}T00:00:05`, last_broker_time: `${DAY}T00:00:05` },
      { rule: 'R9', level: 2, n: 2, first_broker_time: `${DAY}T14:00:00`, last_broker_time: `${DAY}T23:00:00` },
      { rule: 'R13a', level: 2, n: 2, first_broker_time: `${DAY}T22:21:00`, last_broker_time: `${DAY}T22:22:00` },
    ])
    expect(risk).toMatchObject({ balance_at_day_start_minor: 10_000_000, daily_budget_minor: 200_000, budget_used_max_minor: 210_000, open_risk_max_minor: 90_000 })
  })

  /** PROP-1 (D-648): the prop limits as the day's rows logged them — R15's first, an R27 / R28 row's when R15 has none. */
  it('freeze the prop limits from the day’s rows, never from the settings as they are now', () => {
    const { prop } = dayFacts(input({
      alerts: [
        alert('R15', `${DAY}T00:00:05`, { balance_at_day_start_minor: 10_000_000, prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 150, prop_basis: 'equity_now' }, 2),
        alert('R27', `${DAY}T14:00:00`, { state: 'warn', open_risk_minor: 160_000, limit_bp: 200, basis: 'equity_now' }),
        alert('R27', `${DAY}T14:05:00`, { state: 'breach', open_risk_minor: 205_000, limit_bp: 200, basis: 'equity_now' }, 3),
        alert('R28', `${DAY}T15:00:00`, { state: 'warn', floating_loss_minor: 121_000, limit_bp: 150, basis: 'equity_now' }),
      ],
    }))
    expect(prop).toEqual({ open_risk_max_bp: 200, floating_loss_max_bp: 150, basis: 'equity_now', open_risk_peak_minor: 205_000, floating_loss_peak_minor: 121_000 })

    // No R15 that day (the guard started after its hours): the limit an R27 row carried, and nothing of R28's.
    expect(dayFacts(input({ alerts: [alert('R27', `${DAY}T14:00:00`, { state: 'warn', open_risk_minor: 160_000, limit_bp: 200, basis: 'balance_sod' })] })).prop)
      .toEqual({ open_risk_max_bp: 200, floating_loss_max_bp: null, basis: 'balance_sod', open_risk_peak_minor: 160_000, floating_loss_peak_minor: null })
    // A day the guard logged nothing of: not measured, never a zero.
    expect(dayFacts(input()).prop).toEqual({ open_risk_max_bp: null, floating_loss_max_bp: null, basis: null, open_risk_peak_minor: null, floating_loss_peak_minor: null })
  })

  /**
   * **The scenario-accuracy row, from a PLAN-1 group** (the brief's item 8). Two alternatives drawn from an AI's
   * analysis: the long filled and was closed at its target, so the short was not taken. A third plan, from his own
   * analysis, filled and was stopped; a fourth, with no analysis, was cancelled.
   */
  it('say which scenario of an either/or group filled and what it came to, split by the analysis’s source', () => {
    const SOURCE = testId('source')
    const GROUP = testId('group')
    const byAi = analysis({ author: 'AI', author_source_id: SOURCE })
    const mine = analysis()
    const long = plan({ scenario_group_id: GROUP, scenario_label: 'breakout', analysis_card_id: byAi.id })
    const short = plan({ scenario_group_id: GROUP, scenario_label: 'rejection', analysis_card_id: byAi.id, direction: 'SHORT', stop_price_scaled: 440_000, target_price_scaled: 438_000 })
    const own = plan({ analysis_card_id: mine.id })
    const cancelled = plan()
    const fromLong = trade({ from_plan_card_id: long.id })
    const fromOwn = trade({ from_plan_card_id: own.id })
    const member = (card: Card, state: 'open' | 'filled') => ({ id: card.id, group_id: GROUP, label: card.scenario_label, day: DAY, occurred_at: card.occurred_at, state, ticketed: false })

    const { plans, trades } = dayFacts(input({
      cards: [byAi, mine, long, short, own, cancelled, fromLong, fromOwn],
      recorded: [fromLong, fromOwn], linkedPlans: [long, own], analyses: [byAi, mine],
      recordedSettling: [closing(fromLong, { profit_minor: 1884, exit_reason: 'TARGET' }), closing(fromOwn, { loss_minor: 942, exit_reason: 'STOP' })],
      members: [member(long, 'filled'), member(short, 'open')], closedPlanIds: [cancelled.id],
      aiSources: [{ id: SOURCE, name: 'Claude', hidden: 0, created_at: INSTANT, updated_at: INSTANT }],
    }))

    expect(plans).toMatchObject({ n: 4, filled_n: 2, not_taken_n: 1, closed_n: 1, open_n: 0 })
    expect(plans.rows.map((row) => [row.label, row.state, row.outcome])).toEqual([
      ['breakout', 'filled', 'target'], ['rejection', 'not_taken', null], [null, 'filled', 'stop'], [null, 'closed', null],
    ])
    const ai = { how: 'ai', source_id: SOURCE, name: 'Claude' }
    expect(plans.by_source).toEqual([
      { source: ai, plans_n: 2, filled_n: 1, target_n: 1, stop_n: 0, undecided_n: 0 },
      { source: { how: 'own' }, plans_n: 1, filled_n: 1, target_n: 0, stop_n: 1, undecided_n: 0 },
      { source: { how: 'none' }, plans_n: 1, filled_n: 0, target_n: 0, stop_n: 0, undecided_n: 0 },
    ])
    // The trade's own row names the same source, by the same function — the CSV's column cannot disagree with this.
    expect(trades.rows.map((row) => row.analysis_source)).toEqual([ai, { how: 'own' }])
  })

  it('never guess a plan’s outcome: no close is open, an unread reason is not read, closes that disagree are mixed', () => {
    const one = [{ id: 'a', volume_lots_hundredths: 200 }]
    const close = (exit_reason: Card['exit_reason'], closed_volume_lots_hundredths: number | null = null) => ({ settles_card_id: 'a', exit_reason, closed_volume_lots_hundredths })
    expect(planOutcome(one, [])).toBe('open')
    expect(planOutcome(one, [close('TARGET'), close(null)])).toBe('not_read')
    expect(planOutcome(one, [close('TARGET'), close('STOP')])).toBe('mixed')
    expect(planOutcome(one, [close('OTHER')])).toBe('other')
    expect(planOutcome(one, [close('STOP'), close('STOP')])).toBe('stop')
    // A first target taken on half, the rest still running: not "reached its target" yet. Once all of it is closed, it is.
    expect(planOutcome(one, [close('TARGET', 100)])).toBe('open')
    expect(planOutcome(one, [close('TARGET', 100), close('TARGET', 100)])).toBe('target')
  })

  /** PLAN-PARTS-2: the plan's outcome is the whole plan's — never the first half's while the second runs, nor one target's word for both. */
  it('reads a two-target plan’s outcome from both its trades', () => {
    const halves = [{ id: 'one', volume_lots_hundredths: 9 }, { id: 'two', volume_lots_hundredths: 8 }]
    const close = (settles_card_id: string, exit_reason: Card['exit_reason'], closed_volume_lots_hundredths: number) => ({ settles_card_id, exit_reason, closed_volume_lots_hundredths })
    expect(planOutcome(halves, [close('one', 'TARGET', 9)])).toBe('open')
    expect(planOutcome(halves, [close('one', 'TARGET', 9), close('two', 'STOP', 8)])).toBe('mixed')
    expect(planOutcome(halves, [close('one', 'TARGET', 9), close('two', 'TARGET', 8)])).toBe('target')
  })

  it('place each entry inside or outside his allowed hours by the minute on the card', () => {
    const settings = { allowed_from_minute: 10 * 60, allowed_to_minute: 19 * 60 }
    const { time, trades } = dayFacts(input({
      settings,
      cards: [trade({ occurred_at: `${DAY}T10:00:00+03:30` }), trade({ occurred_at: `${DAY}T18:59:59+03:30` }), trade({ occurred_at: `${DAY}T19:00:00+03:30` })],
    }))
    expect(trades.rows.map((row) => row.in_window)).toEqual([true, true, false])
    expect(time).toEqual({ window: { from_minute: 600, to_minute: 1140 }, inside_n: 2, outside_n: 1 })
  })
})

describe('a trade’s stop and target moves', () => {
  /**
   * The fixture's long: entry 4394.12, stop when set 4389.41, target 4403.54. The recorder saw the stop moved to
   * 4391.00 at 12:31 and the target to 4405.00 at 12:40; the pair at close says the stop ended at 4394.12 — a move it
   * never saw.
   */
  it('freeze each step as the card draws it, SL then TP, the unrecorded step with no time', () => {
    const card = trade({ mt5_position_ticket: 'POSITION:7', close_stop_scaled: 439_412 })
    const levelMoves = { 'POSITION:7': [
      { level: 'SL' as const, broker_time: `${DAY}T12:31:00`, price_scale: 100, to_scaled: 439_100 },
      { level: 'TP' as const, broker_time: `${DAY}T12:40:00`, price_scale: 100, to_scaled: 440_500 },
    ] }
    const facts = dayFacts(input({ cards: [card], levelMoves }))
    expect(DayFactsSchema.parse(facts)).toEqual(facts)
    expect(facts.trades.rows[0]?.moves).toEqual([
      { level: 'SL', broker_time: `${DAY}T12:31:00`, price_scaled: 439_100, price_scale: 100, widened: false, gap: false },
      { level: 'SL', broker_time: null, price_scaled: 439_412, price_scale: 100, widened: false, gap: true },
      { level: 'TP', broker_time: `${DAY}T12:40:00`, price_scaled: 440_500, price_scale: 100, widened: true, gap: false },
    ])
    expect(dayFacts(input({ cards: [trade()] })).trades.rows[0]?.moves).toEqual([])
  })
})

describe('whether a day has changed since its snapshot', () => {
  const one = trade({ plan_adherence: 'YES', mt5_position_ticket: 'POSITION:14178684' })
  const frozen = dayFacts(input({ cards: [one] }))
  /** The facts as a version before v4 held them: no `moves` on any row (STOP-HIST-1), and no `mood` (FIELD-1F, v5). */
  const beforeMoves = JSON.parse(JSON.stringify(withoutV9(frozen), (key, value: unknown) => (key === 'moves' || key === 'mood' || key === 'prop' || key === 'entry' || key === 'ceiling' ? undefined : value))) as Omit<typeof frozen, 'facts_version'>
  /** The facts as v4 held them: the moves, and no `mood`. */
  const beforeMood = JSON.parse(JSON.stringify({ ...withoutV9(frozen), mood: undefined, prop: undefined, entry: undefined, ceiling: undefined })) as Omit<typeof frozen, 'facts_version'>

  it('is no for the same day computed again, whatever order its keys come in', () => {
    const reordered = JSON.parse(JSON.stringify({ time: frozen.time, plans: frozen.plans, risk: frozen.risk, process: frozen.process, trades: frozen.trades, day: frozen.day, context: frozen.context, news: frozen.news, mood: frozen.mood, prop: frozen.prop, entry: frozen.entry, ceiling: frozen.ceiling, missed: frozen.missed, exits: frozen.exits, day_end: frozen.day_end, entries: frozen.entries, sweep: frozen.sweep, survive: frozen.survive, waiting: frozen.waiting, facts_version: frozen.facts_version })) as typeof frozen
    expect(factsDiffer(frozen, dayFacts(input({ cards: [one] })))).toBe(false)
    expect(factsDiffer(frozen, reordered)).toBe(false)
  })

  /** CTX-1 (D-562): a v1 snapshot, stored before the day had a context, is compared with what v1 held. */
  it('is no for a v1 snapshot of the same day — a new version alone changes no reviewed day', () => {
    const v1 = JSON.parse(JSON.stringify({ ...beforeMoves, facts_version: 1, context: undefined, news: undefined })) as unknown
    expect(StoredDayFactsSchema.parse(v1).facts_version).toBe(1)
    expect(factsDiffer(StoredDayFactsSchema.parse(v1), dayFacts(input({ cards: [one] })))).toBe(false)
  })

  /** WRAP-2 (D-566): a v2 snapshot, stored before the day had its news, is compared with what v2 held. */
  it('is no for a v2 snapshot of the same day', () => {
    const v2 = JSON.parse(JSON.stringify({ ...beforeMoves, facts_version: 2, news: undefined })) as unknown
    expect(StoredDayFactsSchema.parse(v2).facts_version).toBe(2)
    expect(factsDiffer(StoredDayFactsSchema.parse(v2), dayFacts(input({ cards: [one] })))).toBe(false)
  })

  /** STOP-HIST-1 (D-572): a v3 snapshot, stored before trades carried their moves, is compared with what v3 held. */
  it('is no for a v3 snapshot of the same day — and refuses a v3 row that carries moves', () => {
    const v3 = JSON.parse(JSON.stringify({ ...beforeMoves, facts_version: 3 })) as unknown
    expect(StoredDayFactsSchema.parse(v3).facts_version).toBe(3)
    expect(factsDiffer(StoredDayFactsSchema.parse(v3), dayFacts(input({ cards: [one] })))).toBe(false)
    expect(StoredDayFactsSchema.safeParse({ ...frozen, facts_version: 3 }).success).toBe(false)
  })

  /** FIELD-1F (D-617): a v4 snapshot, stored before the day had its moods, is compared with what v4 held. */
  it('is no for a v4 snapshot of the same day, a mood set since too — and refuses a v4 snapshot that carries moods', () => {
    const v4 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...beforeMood, facts_version: 4 })))
    expect(v4.facts_version).toBe(4)
    expect(factsDiffer(v4, dayFacts(input({ cards: [one] })))).toBe(false)
    expect(factsDiffer(v4, dayFacts(input({ cards: [one], moods: [{ mood: 'TIRED', at: `${DAY}T09:00:00.000Z`, note: null }] })))).toBe(false)
    expect(StoredDayFactsSchema.safeParse({ ...frozen, facts_version: 4 }).success).toBe(false)
  })

  /** PROP-1 (D-648): a v5 snapshot, stored before the day had its prop facts, is compared with what v5 held. */
  it('is no for a v5 snapshot of the same day — and refuses a v5 snapshot that carries prop facts', () => {
    const v5 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...withoutV9(frozen), facts_version: 5, prop: undefined, entry: undefined, ceiling: undefined })))
    expect(v5.facts_version).toBe(5)
    expect(factsDiffer(v5, dayFacts(input({ cards: [one] })))).toBe(false)
    expect(StoredDayFactsSchema.safeParse({ ...frozen, facts_version: 5 }).success).toBe(false)
  })

  it('freezes the day’s moods in the order set, and is yes when they differ from the ones frozen', () => {
    const calm = { mood: 'CALM' as const, at: `${DAY}T05:00:00.000Z`, note: 'خواب خوب' }
    const greedy = { mood: 'GREEDY' as const, at: `${DAY}T08:20:00.000Z`, note: null }
    expect(dayFacts(input()).mood).toEqual({ changes: [] })
    const withMoods = dayFacts(input({ cards: [one], moods: [calm, greedy] }))
    expect(withMoods.mood).toEqual({ changes: [calm, greedy] })
    expect(factsDiffer(withMoods, dayFacts(input({ cards: [one], moods: [calm, greedy] })))).toBe(false)
    expect(factsDiffer(withMoods, dayFacts(input({ cards: [one], moods: [calm] })))).toBe(true)
    expect(factsDiffer(frozen, withMoods)).toBe(true)
  })

  /** The recorder's lines reach the journal when the guard reads them, or by his backfill: not his edit of the day. */
  it('is no when only a trade’s stop moves have arrived since', () => {
    const moved = { 'POSITION:14178684': [{ level: 'SL' as const, broker_time: `${DAY}T12:31:00`, price_scale: 100, to_scaled: 439_100 }] }
    expect(dayFacts(input({ cards: [one], levelMoves: moved })).trades.rows[0]?.moves).toHaveLength(1)
    expect(factsDiffer(frozen, dayFacts(input({ cards: [one], levelMoves: moved })))).toBe(false)
  })

  /** The calendar is MetaTrader's, and rolls out of the recorder's range: a day whose news now reads otherwise is not edited. */
  it('is no when only the day’s news reads differently now', () => {
    const cpi = { value_id: '1', name: 'CPI m/m', code: 'cpi', currency: 'USD', at_broker_unix: 0, at: `${DAY}T16:00:00+03:30`, ignored: false, importance: 'HIGH' as const }
    expect(factsDiffer(frozen, dayFacts(input({ cards: [one], news: { state: 'known', events: [cpi] } })))).toBe(false)
  })

  it('freezes the releases that made it a news day — not one he set aside — and unknown as unknown', () => {
    const at = `${DAY}T16:00:00+03:30`
    const release = (value_id: string, ignored: boolean) => ({ value_id, name: `R${value_id}`, code: 'x', currency: 'USD', at_broker_unix: 0, at, ignored, importance: 'HIGH' as const })
    expect(dayFacts(input({ news: { state: 'known', events: [release('1', false), release('2', true)] } })).news).toEqual({ state: 'known', events: [{ name: 'R1', currency: 'USD', at }] })
    expect(dayFacts(input()).news).toEqual({ state: 'unknown' })
    expect(StoredDayFactsSchema.parse(dayFacts(input({ news: { state: 'known', events: [release('1', false)] } }))).facts_version).toBe(13)
  })

  it('is yes when the day’s context calls differ from the ones frozen', () => {
    const call = { context: 'DOWN' as const, set_at: `${DAY}T08:10:00+03:30`, note: '' }
    expect(factsDiffer(frozen, dayFacts(input({ cards: [one], contexts: [call] })))).toBe(true)
    expect(dayFacts(input({ contexts: [call, { ...call, context: 'RANGE', set_at: `${DAY}T09:43:00+03:30` }] })).context)
      .toEqual({ changes: [call, { ...call, context: 'RANGE', set_at: `${DAY}T09:43:00+03:30` }], final: 'RANGE' })
  })

  /** `data-integrity-reviewer`: his allowed hours are a setting of today, and an AI's name is one he may change. */
  it('is no when only his allowed hours, or the name of an AI, have changed since', () => {
    const SOURCE = testId('source')
    const byAi = analysis({ author: 'AI', author_source_id: SOURCE })
    const drawn = plan({ analysis_card_id: byAi.id })
    const named = (name: string) => input({ cards: [byAi, drawn, one], analyses: [byAi], aiSources: [{ id: SOURCE, name, hidden: 0, created_at: INSTANT, updated_at: INSTANT }] })
    expect(factsDiffer(dayFacts(named('Claude')), dayFacts(named('Claude 5')))).toBe(false)
    expect(factsDiffer(frozen, dayFacts(input({ cards: [one], settings: { allowed_from_minute: 0, allowed_to_minute: 60 } })))).toBe(false)
  })

  it('is yes once a trade card of the day is edited', () => {
    expect(factsDiffer(frozen, dayFacts(input({ cards: [{ ...one, plan_adherence: 'NO' }] })))).toBe(true)
  })
})
