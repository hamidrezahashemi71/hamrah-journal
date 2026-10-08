import { describe, expect, it } from 'vitest'

import { DEALS } from '../server/test-support/deals-snapshot.ts'
import type { Deal } from './schemas/deal.ts'
import type { Instrument } from './schemas/instrument.ts'
import { resultFillFor } from './result-fill.ts'

const XAUUSD: Instrument = {
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10000, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30', confirmed_login: null,
  fill_login: null, fill_ticket: null, fill_open_price_scaled: null, fill_close_price_scaled: null,
  fill_volume_lots_hundredths: null, fill_profit_minor: null,
}

/** His closing deals of 2026-10-06, as the connector answered them (`deals-snapshot.ts`). */
const dealOf = (ticket: string): Deal => {
  const found = DEALS.deals.find((deal) => deal.ticket === ticket)
  if (found === undefined) throw new Error(`no ${ticket} in the fixture`)
  return found
}
const WIN = dealOf('DEAL:342001982') // profit 5.26, commission -0.07
const LOSS = dealOf('DEAL:342133428') // profit -188.25, commission -1.12

describe('resultFillFor — one closing deal, its net', () => {
  it('nets profit, commission and swap of that one deal into the profit column', () => {
    const outcome = resultFillFor(WIN, [XAUUSD], [])
    expect(outcome).toEqual({
      ok: true,
      fill: {
        symbol: 'XAUUSD', profit_minor: 526 - 7, loss_minor: 0, mt5_ticket: 'DEAL:342001982',
        commission_minor: -7, swap_minor: 0, broker_time: '2026-10-06T11:42:25', position_id: 385_735_537,
      },
    })
  })

  it('puts a net loss in the loss column as a magnitude, the costs inside it', () => {
    const outcome = resultFillFor(LOSS, [XAUUSD], [])
    if (!outcome.ok) throw new Error('refused')
    expect(outcome.fill.profit_minor).toBe(0)
    expect(outcome.fill.loss_minor).toBe(18_825 + 112)
  })

  it('counts a swap in the net', () => {
    const outcome = resultFillFor({ ...WIN, swap_minor: -30 }, [XAUUSD], [])
    if (!outcome.ok) throw new Error('refused')
    expect(outcome.fill.profit_minor).toBe(526 - 7 - 30)
  })

  it('gives a flat close two zeros, never a negative zero or a missing column', () => {
    const outcome = resultFillFor({ ...WIN, profit_minor: 7 }, [XAUUSD], [])
    if (!outcome.ok) throw new Error('refused')
    expect([outcome.fill.profit_minor, outcome.fill.loss_minor]).toEqual([0, 0])
  })

  it('refuses a symbol the journal has no row for, by its name', () => {
    expect(resultFillFor({ ...WIN, symbol: 'GER40' }, [XAUUSD], [])).toEqual({ ok: false, refusal: { reason: 'unknown-symbol', symbol: 'GER40' } })
  })

  it('refuses a fee rather than dropping the money', () => {
    expect(resultFillFor({ ...WIN, fee_minor: -3 }, [XAUUSD], [])).toEqual({ ok: false, refusal: { reason: 'fee-charged', fee_minor: -3 } })
  })

  it('says a ticket a live #result holds is taken', () => {
    expect(resultFillFor(WIN, [XAUUSD], ['DEAL:342001982'])).toEqual({ ok: false, refusal: { reason: 'ticket-taken', ticket: 'DEAL:342001982' } })
  })
})
