import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, listCardsByDay } from '../repository/cards.ts'
import { addDayMood } from '../repository/day-moods.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { savePropRules } from '../repository/guard-settings.ts'
import { recordLeg } from '../repository/pyramid-facts.ts'
import { DEFAULT_PROP_RULES } from '../../shared/schemas/guard-settings.ts'
import { makeAccount, makeCardOfKind, makeResultCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { dayAttachments } from './day-attachments.ts'

/**
 * **A day's trade stamps, read from a real journal** (GREEN-1, D-657) — `readStampInput`'s window through the day read's
 * `trade_stamps`: his day is ahead of the broker's, so the tab 2026-10-20 holds a trade of the broker's 10-19, numbered
 * among that broker day's trades filed on his 10-19; a pyramid's leg 1 filed days before is read too; a mood of another
 * account is not his.
 *
 * Both brokers run at UTC+3 and he at UTC+3:30: broker 15:21 is 12:21Z, his 15:51.
 */
let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const instantOf = (broker: string): string => new Date(Date.parse(`${broker}Z`) - 180 * 60_000).toISOString()
const DAY = '2026-10-20'

describe('the day read’s trade stamps', () => {
  it('number, date and place each of the tab’s trades from the broker days around it', () => {
    const account = createAccount(temp.db, makeAccount())
    const other = createAccount(temp.db, makeAccount({ id: testId('other'), name: 'Other' }))
    const add = (card: Card): Card => createCard(temp.db, card, BY_OWNER)
    const trade = (day: string, broker: string, over: Partial<Card> = {}): Card =>
      add(makeTradeCard(account.id, { day, mt5_broker_time: broker, occurred_at: instantOf(broker), ...over }))

    trade('2026-10-19', '2026-10-19T20:00:00') // the broker's 10-19, his 10-19: trade 1 of that broker day
    // A trade he deleted, on the day before his tab: it is no trade of the broker's 10-19, and numbers nothing.
    deleteCard(temp.db, trade('2026-10-19', '2026-10-19T21:00:00').id, instantOf('2026-10-20T09:00:00'))
    const late = trade(DAY, '2026-10-19T23:40:00') // the broker's 10-19, his 00:10 on 10-20: trade 2 of it
    // Three days back, outside the tab's window: a loss, then the leg 1 of a pyramid whose leg 2 is on the tab.
    const before = trade('2026-10-17', '2026-10-17T09:00:00')
    add(makeResultCard(account.id, { day: '2026-10-17', settles_card_id: before.id, mt5_broker_time: '2026-10-17T09:30:00', occurred_at: instantOf('2026-10-17T09:30:00'), loss_minor: 500 }))
    const leg1 = trade('2026-10-17', '2026-10-17T10:00:00', { mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1 })
    const plan = add(makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: DAY, occurred_at: instantOf('2026-10-20T15:15:00') }))
    const first = trade(DAY, '2026-10-20T15:00:00')
    add(makeResultCard(account.id, { day: DAY, settles_card_id: first.id, mt5_broker_time: '2026-10-20T15:16:00', occurred_at: instantOf('2026-10-20T15:16:00'), loss_minor: 118_087 }))
    const second = trade(DAY, '2026-10-20T15:21:00', { from_plan_card_id: plan.id })
    const leg2 = trade(DAY, '2026-10-20T16:00:00', { mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 2 })
    addDayMood(temp.db, { id: testId('mood'), account_id: account.id, broker_day: DAY, at: instantOf('2026-10-20T14:00:00'), mood: 'GREEDY', note: null })
    addDayMood(temp.db, { id: testId('mood'), account_id: other.id, broker_day: DAY, at: instantOf('2026-10-20T15:10:00'), mood: 'ANGRY', note: null })

    const stamps = dayAttachments(temp.db, account.id, listCardsByDay(temp.db, account.id, DAY)).trade_stamps

    expect(Object.keys(stamps).sort()).toEqual([late.id, first.id, second.id, leg2.id].sort())
    expect(stamps[late.id]).toMatchObject({ trade_no: 2, session: 'new_york', entry_mood: null })
    expect(stamps[first.id]).toMatchObject({ trade_no: 1, streak_before: [], has_plan: false, plan_age_min: null, session: 'london', entry_mood: 'GREEDY' })
    expect(stamps[second.id]).toEqual({
      has_plan: true, plan_age_min: 6, since_last_loss_min: 5, trade_no: 2, streak_before: ['L'],
      session: 'london', minutes_to_ny_open: 69, entry_mood: 'GREEDY',
      entry_source: null, // EXEC-1: a trade holding no MetaTrader position — not known, never MANUAL
      alive_tomorrow: null, setup_outside: false, // SURVIVE-1: no leg row for a hand-typed trade, and no setup list
    })
    // A leg is leg 1's position: its number and streak are leg 1's on the broker's 10-17 — the days around leg 1 are
    // read too — while its loss gap is its own fill's.
    expect(stamps[leg2.id]).toMatchObject({ trade_no: 2, streak_before: ['L'], since_last_loss_min: 44, session: 'london' })
    expect(leg1.day).toBe('2026-10-17')
  })

  /**
   * SURVIVE-1 (D-779, D-781): «فردا» from the leg row the guard wrote for the trade's position, and the setup list from
   * the account's prop rules. Red-proofs, each against this file alone: the leg rows read by another account; the list
   * never read — each turned this case red.
   */
  it('takes «فردا» from the guard’s leg row of the position, and the setup lock from the account’s list', () => {
    const account = createAccount(temp.db, makeAccount())
    const other = createAccount(temp.db, makeAccount({ id: testId('other'), name: 'Other' }))
    const leg = (accountId: string, position: number, state: 'yes' | 'at_risk') => recordLeg(temp.db, {
      account_id: accountId, position_id: position, broker_day: DAY, pyramid_id: `DEAL:${String(position)}`, leg_index: 1, room_before_minor: 20_000,
      allowed_risk_minor: 7_300, risk_minor: 7_300, broker_time: '2026-10-20T15:00:00', occurred_at: instantOf('2026-10-20T15:00:00'), survive_state: state,
    })
    leg(account.id, 385_816_903, 'at_risk')
    leg(other.id, 385_816_999, 'yes')
    savePropRules(temp.db, account.id, { ...DEFAULT_PROP_RULES, allowed_setups: ['BRK'] }, instantOf('2026-10-20T09:00:00'))
    const trade = (broker: string, over: Partial<Card>): Card =>
      createCard(temp.db, makeTradeCard(account.id, { day: DAY, mt5_broker_time: broker, occurred_at: instantOf(broker), ...over }), BY_OWNER)
    const seen = trade('2026-10-20T15:00:00', { mt5_position_ticket: 'POSITION:385816903', setup_id: 'SP2L@1.0' })
    const elsewhere = trade('2026-10-20T16:00:00', { mt5_position_ticket: 'POSITION:385816999', setup_id: 'NONE' })

    const stamps = dayAttachments(temp.db, account.id, listCardsByDay(temp.db, account.id, DAY)).trade_stamps

    expect(stamps[seen.id]).toMatchObject({ alive_tomorrow: 'at_risk', setup_outside: true })
    // «Main» (NONE) is never outside — the built-in play, his main path (HOUG-1, D-1026).
    expect(stamps[elsewhere.id]).toMatchObject({ alive_tomorrow: null, setup_outside: false })
  })

  it('reads nothing for a day with no trade', () => {
    const account = createAccount(temp.db, makeAccount())
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.NOTE, { day: DAY }), BY_OWNER)
    expect(dayAttachments(temp.db, account.id, listCardsByDay(temp.db, account.id, DAY)).trade_stamps).toEqual({})
  })
})
