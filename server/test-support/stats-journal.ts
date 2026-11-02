import fs from 'node:fs'
import path from 'node:path'

import { getCardKind } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import type { Table } from '../domain/stats/rows.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { getGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { setHypoOutcome } from '../repository/plan-missed.ts'
import { makeAccount, makeCard, makeCardOfKind, makeResultCard, makeTradeCard, POSITION } from './fixtures.ts'

export const D1 = '2026-10-20'
export const D2 = '2026-10-21'
export const D3 = '2026-10-22'
const at = (day: string, hhmm: string): string => `${day}T${hhmm}:00+03:30`

/**
 * **A journal with every STATS-1A figure in it** (XAUUSD at 0.01 lot: the stop 4.71 below the entry risks 4.71 USD).
 * Opening balance 10,000.00; R30 5 % of the day's start, R31 12 % static.
 *
 * - D1 — five trades, no plan: +9.42 (+2.00R), −4.71 (−1R), +4.71 (+1R, PRE_SPEND), −4.71 (−1R), −2.35 (−0.50R).
 *   Day net +2.36 · +0.50R. No MAE reading: the day's lowest equity is not known.
 * - D2 — one trade from a FIRST_TOUCH plan: +9.42 (+2.00R), its worst at 4390.00 (−4.12). Lowest equity 10,002.36 −
 *   4.12 = 9,998.24, exact: the day's every balance move is that position. A new P/L peak after D1's, so D2 and D3 are
 *   "the day after a peak".
 * - D3 — a trade still open, a 500.00 deposit, and two plans marked missed: one walked to its target, one not read.
 *
 * Six closed: gross win 23.55, loss 11.77 → PF 2.00. The largest fall: −7.06 · −1.50R over trades 2–5 from the +9.42
 * peak, 0.07 % of 10,009.42. The longest losing streak: trades 4–5, −7.06 · −1.50R. The worst day: D1, +2.36 · +0.50R.
 */
export function seedStatsJournal(db: Db) {
  const account = createAccount(db, makeAccount({ name: 'Stats', opened_on: '2026-10-01' }))
  saveGuardSettings(db, account.id, { ...getGuardSettings(db, account.id), prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1200 }, '2026-10-01T00:00:00Z')
  const card = (one: Card, by: 'owner' | 'system' = 'owner'): Card => createCard(db, one, { by })
  const closed = (day: string, hhmm: string, money: Partial<Card>, extra: Partial<Card> = {}): Card => {
    const trade = card(makeTradeCard(account.id, { day, occurred_at: at(day, hhmm), volume_lots_hundredths: 1, ...extra }))
    card(makeResultCard(account.id, { day, occurred_at: at(day, `${hhmm.slice(0, 3)}${String(Number(hhmm.slice(3)) + 5).padStart(2, '0')}`), settles_card_id: trade.id, ...money }))
    return trade
  }

  closed(D1, '09:00', { profit_minor: 942 })
  closed(D1, '09:30', { loss_minor: 471 })
  closed(D1, '10:00', { profit_minor: 471 }, { mistake_tags: ['PRE_SPEND'] })
  closed(D1, '10:30', { loss_minor: 471 })
  closed(D1, '11:00', { loss_minor: 235 })

  const plan = card(makeCard(account.id, { kind: 'PLAN', day: D2, occurred_at: at(D2, '08:30'), body: 'plan', ...POSITION, entry_type: 'FIRST_TOUCH' }))
  closed(D2, '09:00', { profit_minor: 942 }, {
    from_plan_card_id: plan.id, mt5_ticket: 'DEAL:6001', mfe_price_scaled: 440_354, mae_price_scaled: 439_000, avg_exit_price_scaled: 440_354, excursion_timeframe: 'M1',
  })

  card(makeTradeCard(account.id, { day: D3, occurred_at: at(D3, '09:00'), volume_lots_hundredths: 1 }))
  card(makeCardOfKind(account.id, getCardKind('BALANCE'), { day: D3, occurred_at: at(D3, '12:00'), amount_minor: 50_000 }), 'system')
  const walked = card(makeCard(account.id, { kind: 'PLAN', day: D3, occurred_at: at(D3, '08:00'), body: 'missed', ...POSITION, missed_at: '2026-10-22T06:00:00Z' }))
  setHypoOutcome(db, walked.id, 'TARGET', '2026-10-22T08:00:00Z')
  card(makeCard(account.id, { kind: 'PLAN', day: D3, occurred_at: at(D3, '08:10'), body: 'missed', ...POSITION, missed_at: '2026-10-22T06:10:00Z' }))
  return { account }
}

/** RFC 4180, as `cell` writes it, with its formula guard undone; an empty cell is null — the export's own reading. */
function parseCsv(text: string): (string | null)[][] {
  const rows: (string | null)[][] = []
  let row: (string | null)[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index += 1 } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' } else if (char === '\r' && text[index + 1] === '\n') {
      row.push(field); rows.push(row); row = []; field = ''; index += 1
    } else field += char
  }
  return rows.map((cells) => cells.map((one) => (one === '' ? null : /^'[=+@]/.test(one ?? '') ? (one ?? '').slice(1) : one)))
}

/** An exported folder's datasets, read back from its CSV files alone. */
export function tablesFromExport(folder: string): Table[] {
  return ['v_trades_enriched', 'v_plans_enriched', 'v_days', 'v_breakouts'].map((view) => {
    const [header, ...rows] = parseCsv(fs.readFileSync(path.join(folder, `${view}.csv`), 'utf8'))
    return { view, header: (header ?? []).map((name) => name ?? ''), rows }
  })
}
