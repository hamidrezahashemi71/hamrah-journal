import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createFillVoice, FILL_FRESH_MS, fillLine, fillQuiet, fillsToSay, type FillDoor, type FreshPlanTrade } from './fill-voice.ts'
import { FILL_WORDS } from './fill-words.ts'

/**
 * **A plan's fill is heard — the rule and its words** (DESK-NOTIFY-1 part B, D-1098): a #trade from a plan, written after
 * this run started, its deal at most two minutes old, its account's sound on, said once — keyed by the fill; decided while
 * off too; every fill of one tick in one window, a line each. Never a price, never money. His clock is Tehran's here.
 *
 * Red-proofed against this file alone: the run's start dropped from the rule (a card from before a restart said again).
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

const START = Date.parse('2026-11-24T14:00:00+03:30')
const NOW = Date.parse('2026-11-24T14:22:21+03:30')

/** His fill of 2026-11-23, moved to today: leg 1 of a two-target plan, written in the tick after its deal. */
const FILL: FreshPlanTrade = {
  account_id: 'acc-alpari', mt5_ticket: 'DEAL:360012132', created_at: '2026-11-24T14:22:18.019+03:30', occurred_at: '2026-11-24T14:22:17.000+03:30',
  mt5_broker_time: '2026-11-24T12:52:17', symbol: 'XAUUSD', direction: 'SHORT', volume_lots_hundredths: 8, plan_ref: 'P-HGXW1',
}
const LEG_2: FreshPlanTrade = { ...FILL, mt5_ticket: 'DEAL:360012133', volume_lots_hundredths: 9 }

const decide = (trades: readonly FreshPlanTrade[], overrides: Partial<Parameters<typeof fillsToSay>[1]> = {}) =>
  fillsToSay(trades, { nowMs: NOW, startedAtMs: START, decided: new Set(), soundOn: () => true, ...overrides })

describe('which fills are said', () => {
  it('a fill written after the start, its deal seconds old, its sound on — said', () => {
    expect(decide([FILL])).toEqual({ say: [FILL], decided: ['acc-alpari|DEAL:360012132'] })
  })

  it('never a card written before this run started — a restart replays nothing', () => {
    expect(decide([FILL], { startedAtMs: Date.parse(FILL.created_at) + 1 })).toEqual({ say: [], decided: [] })
  })

  it('a deal at most two minutes old; one older is a catch-up, not news', () => {
    const at = Date.parse(FILL.occurred_at)
    expect(decide([FILL], { nowMs: at + FILL_FRESH_MS }).say).toEqual([FILL])
    expect(decide([FILL], { nowMs: at + FILL_FRESH_MS + 1_000 }).say).toEqual([])
  })

  it('once: a fill decided before is not said again — keyed by the fill, so a card made again for it is not either', () => {
    expect(decide([FILL], { decided: new Set(['acc-alpari|DEAL:360012132']) }).say).toEqual([])
    expect(decide([FILL, { ...FILL, created_at: '2026-11-24T14:22:19.000+03:30' }]).say).toEqual([FILL])
  })

  it('its sound off: not said, and decided — turning it on never says it late', () => {
    expect(decide([FILL], { soundOn: () => false })).toEqual({ say: [], decided: ['acc-alpari|DEAL:360012132'] })
  })

  it('each account by its own switch', () => {
    const other = { ...LEG_2, account_id: 'acc-fenefx' }
    expect(decide([FILL, other], { soundOn: (account) => account === 'acc-fenefx' }).say).toEqual([other])
  })
})

describe('what the window says', () => {
  it('the minute, «پر شد», the order and the plan — in Farsi and in English; no price, no money', () => {
    expect(fillLine(FILL, FILL_WORDS.fa)).toBe('14:22 · پر شد · XAUUSD فروش 0.08 · P-HGXW1')
    expect(fillLine(FILL, FILL_WORDS.en)).toBe('14:22 · filled · XAUUSD sell 0.08 · P-HGXW1')
    expect(fillQuiet(FILL, FILL_WORDS.fa)).toBe('12:52 بروکر')
    expect(fillQuiet(FILL, FILL_WORDS.en)).toBe('12:52 broker time')
  })

  it('leaves out what a card has not — a plan with no ref, a trade with no side — never "null"', () => {
    expect(fillLine({ ...FILL, plan_ref: null }, FILL_WORDS.fa)).toBe('14:22 · پر شد · XAUUSD فروش 0.08')
    expect(fillLine({ ...FILL, direction: null, volume_lots_hundredths: null }, FILL_WORDS.en)).toBe('14:22 · filled · XAUUSD · P-HGXW1')
    expect(fillQuiet({ ...FILL, mt5_broker_time: null }, FILL_WORDS.fa)).toBe('')
  })

  it('every fill of one tick in one window: a line each, one chime, staying until ×', () => {
    const said: Parameters<FillDoor['say']>[0][] = []
    const voice = createFillVoice({ freshPlanTrades: () => [FILL, LEG_2], soundOn: () => true, door: { say: (request) => { said.push(request) } }, language: () => 'fa', startedAtMs: START })
    voice.afterGuard(new Date(NOW))
    voice.afterGuard(new Date(NOW + 5_000))
    expect(said).toEqual([{
      lines: ['14:22 · پر شد · XAUUSD فروش 0.08 · P-HGXW1', '14:22 · پر شد · XAUUSD فروش 0.09 · P-HGXW1'], quiet: '12:52 بروکر', mark: 'none', stay: 'until-closed', sound: 'fill',
    }])
  })

  it('hears a card written in the start’s own second — `created_at` has whole seconds, so the start is read in them too', () => {
    const said: unknown[] = []
    const sameSecond = { ...FILL, created_at: '2026-11-24T14:22:18+03:30' }
    const voice = createFillVoice({ freshPlanTrades: () => [sameSecond], soundOn: () => true, door: { say: (request) => { said.push(request) } }, language: () => 'en', startedAtMs: Date.parse('2026-11-24T14:22:18.300+03:30') })
    voice.afterGuard(new Date(NOW))
    expect(said).toHaveLength(1)
  })

  it('a switch that cannot be read is reported once and counts as off — the fill decided, not read again every tick', () => {
    const said: unknown[] = []
    const reported: unknown[] = []
    let reads = 0
    const voice = createFillVoice({
      freshPlanTrades: () => [FILL], soundOn: () => { reads += 1; throw new Error('the row would not parse') }, door: { say: (request) => { said.push(request) } },
      language: () => 'en', startedAtMs: START, report: (cause) => reported.push(cause),
    })
    voice.afterGuard(new Date(NOW))
    voice.afterGuard(new Date(NOW + 5_000))
    expect([said.length, reported.length, reads]).toEqual([0, 1, 1])
  })

  it('reads only the last two minutes, never before the run’s start', () => {
    const asked: number[] = []
    const voice = createFillVoice({ freshPlanTrades: (sinceMs) => { asked.push(sinceMs); return [] }, soundOn: () => true, door: { say: () => undefined }, language: () => 'en', startedAtMs: START })
    voice.afterGuard(new Date(START + 30_000))
    voice.afterGuard(new Date(NOW))
    expect(asked).toEqual([START, NOW - FILL_FRESH_MS])
  })
})
