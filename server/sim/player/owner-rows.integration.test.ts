import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import { readDatasets } from '../../analytics/datasets.ts'
import { installAnalyticsViews, VIEW_NAMES } from '../../analytics/install.ts'
import { currentBalance } from '../../domain/balance.ts'
import { dayFacts } from '../../domain/day-review/facts.ts'
import { readDayReviewInput } from '../../http/day-review-input.ts'
import { createAccount } from '../../repository/accounts.ts'
import { createCard, listBalanceAffectingCards, listCardsByMonth } from '../../repository/cards.ts'
import { addSimPlayer } from '../../repository/sim-players.ts'
import { DAY, seedAnalyticsJournal } from '../../test-support/analytics-journal.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../../test-support/temp-db.ts'

/**
 * **A mechanical row is never counted as his** (SIM-4; the brief's test, and scope-warden's must-fix 1). His SIM day —
 * its facts (the day review, the simulator's result screen, `trades.csv`), his month's calendar, his balance and every
 * analytics dataset of his — reads the same with a twin beside it holding a closed mechanical trade on the same day;
 * and in every view the twin's rows say MECHANICAL, his OWNER.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

function hisJournal(db: TempDb['db'], accountId: string) {
  const all = { from: '2026-10-01', to: '2026-10-31' }
  return {
    facts: dayFacts(readDayReviewInput(db, accountId, DAY)),
    month: listCardsByMonth(db, accountId, '2026-10'),
    balance: currentBalance(1_000_000, listBalanceAffectingCards(db, accountId)),
    datasets: readDatasets(db, { accountId, ...all }),
  }
}

describe('his SIM day, with a twin beside it', () => {
  it('reads the same — facts, calendar, balance, datasets — and every view names the twin\'s rows MECHANICAL', () => {
    installAnalyticsViews(temp.db)
    const { account } = seedAnalyticsJournal(temp.db, { account_type: 'SIM', mt5_account_number: 10_000_001 })
    const before = hisJournal(temp.db, account.id)

    const twin = createAccount(temp.db, makeAccount({ name: 'Mechanical · FeneFX', account_type: 'SIM', mt5_account_number: 10_500_001, opened_on: '2026-10-01' })).id
    addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: account.id, is_on: true, switched_at: INSTANT, created_at: INSTANT })
    const plan = createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD', direction: 'LONG', mt5_ticket: 'ORDER:5500001', plan_source: 'PENDING_ORDER' }), { by: 'system' })
    const trade = createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.TRADE, {
      day: DAY, symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 439_000, stop_price_scaled: 438_000, volume_lots_hundredths: 2,
      from_plan_card_id: plan.id, mt5_ticket: 'DEAL:7500001', mt5_broker_time: `${DAY}T10:30:00`,
    }), { by: 'sync' })
    createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.RESULT, { day: DAY, settles_card_id: trade.id, profit_minor: 0, loss_minor: 20_000, mt5_ticket: 'DEAL:7500002' }), { by: 'sync' })

    installAnalyticsViews(temp.db)
    expect(hisJournal(temp.db, account.id)).toEqual(before)
    for (const view of VIEW_NAMES) {
      const rows = temp.db.prepare<[], { account_id: string; actor: string }>(`SELECT account_id, actor FROM ${view}`).all()
      expect(rows.filter((row) => row.account_id === account.id).every((row) => row.actor === 'OWNER'), view).toBe(true)
      expect(rows.filter((row) => row.account_id === twin).every((row) => row.actor === 'MECHANICAL'), view).toBe(true)
    }
    const actors = temp.db.prepare<[string], { actor: string }>('SELECT actor FROM v_trades_enriched WHERE account_id = ?').all(twin)
    expect(actors).toEqual([{ actor: 'MECHANICAL' }])
  })
})
