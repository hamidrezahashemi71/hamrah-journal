import { describe, expect, it } from 'vitest'

import { makeResultCard, makeTradeCard } from '../../server/test-support/fixtures.ts'
import type { Card } from '../schemas/card.ts'
import { NO_SETUP_ID } from '../schemas/setup.ts'
import type { MoodRow } from '../trade-stamps/broker-wall.ts'
import { afterResultsOf, missingOf, pendingOf, type AfterResultInput } from './answers.ts'

const ACCOUNT = 'account-a'
const DAY = '2026-11-19'
const trade = (id: string, overrides: Partial<Card> = {}): Card =>
  makeTradeCard(ACCOUNT, { id, mt5_ticket: `DEAL:${id}`, volume_lots_hundredths: 100, symbol: 'XAUUSD', direction: 'LONG', ...overrides })
const result = (id: string, settles: string, at: string, overrides: Partial<Card> = {}): Card =>
  makeResultCard(ACCOUNT, { id, day: DAY, settles_card_id: settles, occurred_at: at, closed_volume_lots_hundredths: 100, ...overrides })
const mood = (at: string): MoodRow => ({ account_id: ACCOUNT, broker_day: DAY, at, mood: 'CALM' })
const input = (over: Partial<AfterResultInput>): AfterResultInput => ({ trades: [], settling: [], moods: [], triggers: new Map(), planAges: new Map(), ...over })

describe('each closing result and his answers at it', () => {
  it('names the first leg, the close, and nothing answered yet — in the order the positions closed', () => {
    const facts = afterResultsOf(input({
      trades: [trade('t1', { setup_id: NO_SETUP_ID }), trade('t2', { setup_id: 'setup-play-1' })],
      settling: [result('r2', 't2', '2026-11-19T11:00:00+03:30'), result('r1', 't1', '2026-11-19T10:00:00+03:30')],
      planAges: new Map([['t2', 40]]),
    }))
    expect(facts.map((fact) => [fact.result_card_id, fact.trade_card_id, fact.trigger_asked])).toEqual([['r1', 't1', true], ['r2', 't2', false]])
    expect(facts[0]).toMatchObject({ mood: null, adherence: null, trigger: null, symbol: 'XAUUSD', direction: 'LONG', day: DAY })
  })

  it('reads each answer where it is kept', () => {
    const [fact] = afterResultsOf(input({
      trades: [trade('t1', { plan_adherence: 'PARTLY' })],
      settling: [result('r1', 't1', '2026-11-19T10:00:00+03:30')],
      moods: [mood('2026-11-19T06:35:00.000Z')],
      triggers: new Map([['t1', 'LONG_WAIT']]),
    }))
    expect(fact).toMatchObject({ mood: 'CALM', adherence: 'PARTLY', trigger: 'LONG_WAIT' })
    expect(fact === undefined ? null : missingOf(fact)).toEqual([])
  })

  it('leaves out a part close and a result that settles nothing', () => {
    const facts = afterResultsOf(input({
      trades: [trade('t1', { volume_lots_hundredths: 330 })],
      settling: [result('r1', 't1', '2026-11-19T10:00:00+03:30', { closed_volume_lots_hundredths: 165 }), result('r9', 'elsewhere', '2026-11-19T10:05:00+03:30')],
    }))
    expect(facts).toEqual([])
  })
})

describe('what is still unanswered, and what today asks', () => {
  const [open] = afterResultsOf(input({ trades: [trade('t1')], settling: [result('r1', 't1', '2026-11-19T10:00:00+03:30')] }))
  if (open === undefined) throw new Error('no fact')

  it('lists the missing questions in the dialog’s order, the trigger only where asked', () => {
    expect(missingOf(open)).toEqual(['mood', 'adherence', 'trigger'])
    expect(missingOf({ ...open, trigger_asked: false })).toEqual(['mood', 'adherence'])
  })

  it('asks today’s results only, and only while something is missing', () => {
    expect(pendingOf([open], DAY)).toEqual([open])
    expect(pendingOf([open], '2026-11-20')).toEqual([])
    expect(pendingOf([open], null)).toEqual([])
    expect(pendingOf([{ ...open, mood: 'CALM', adherence: 'YES', trigger: 'CLEAR_SETUP' }], DAY)).toEqual([])
  })
})
