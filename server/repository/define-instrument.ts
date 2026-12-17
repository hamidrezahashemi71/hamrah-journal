import type { InstrumentFill } from '../../shared/schemas/instrument-fill.ts'
import type { BrokerSpec } from '../../shared/schemas/instrument-spec.ts'
import { InstrumentSchema, type Instrument } from '../../shared/schemas/instrument.ts'
import type { Db } from '../db/connection.ts'
import { getInstrument, INSTRUMENT_COLUMNS } from './instruments.ts'

/** What became of a definition that was asked for. */
export type Defined =
  | { readonly ok: true; readonly instrument: Instrument }
  /** The account already defines this symbol. The row that stands is carried, so the screen can show it. */
  | { readonly ok: false; readonly reason: 'already-defined'; readonly instrument: Instrument }

/**
 * **Write an account's definition of a symbol — ONCE** (INSTR-1, owner's ruling 2026-10-12, D-481 …).
 *
 * The only statement in the codebase that puts a figure into `instruments`, and it is an `INSERT`: there is still no
 * `UPDATE` of a figure anywhere, so D-272's guarantee — a figure never moves under the cards it prices — holds for a
 * row written here exactly as for one a migration seeded. A second definition of the same symbol on the same account
 * is refused with the one that stands, by the read below and, under it, by the primary key.
 *
 * What may be written is `shared/instrument-definition.ts`'s question, decided by the route against a terminal whose
 * login it has matched to this account; this layer writes the row it is given, whole, or not at all. A restore uses
 * it too, so a row from a backup passes the same schema and the same CHECKs (D-087).
 *
 * Its own file because `instruments.ts` is at its length ceiling, and because this is the one write there that is not
 * a confirmation: a reader looking for "what can put a number into this table" finds one function.
 */
export function defineInstrument(db: Db, instrument: Instrument): Defined {
  const row = InstrumentSchema.parse(instrument)
  const standing = getInstrument(db, row.account_id, row.symbol)
  if (standing !== null) return { ok: false, reason: 'already-defined', instrument: standing }

  db.prepare(
    `INSERT INTO instruments (${INSTRUMENT_COLUMNS})
     VALUES (@account_id, @symbol, @price_scale, @value_per_unit_minor, @lot_step, @min_lot, @value_source, @confirmed_login,
             @fill_login, @fill_ticket, @fill_open_price_scaled, @fill_close_price_scaled, @fill_volume_lots_hundredths,
             @fill_profit_minor, @spec_server, @spec_login, @spec_contract_value_per_unit_minor, @spec_tick_value_per_unit_minor,
             @max_lot, @spec_read_at, @risk_per_trade_bp, @day_loss_max_bp, @created_at, @updated_at)`,
  ).run(row)
  return { ok: true, instrument: row }
}

/**
 * **The row a definition is written as**, from the reading it came from — one place, for the press on «ثبت مشخصات»
 * (`instrument-define.ts`) and the journal's own confirmations (`terminal/instrument-auto.ts`, TERM-1). What vouches
 * for the multiplier: the terminal agreeing with itself (`fill` null — `MT5`, its login), or the deal that paid it out
 * (`MANUAL`, the fill's own login — which, reused from another login on the same server, is that login, D-831).
 */
export function definitionRow(
  accountId: string, symbol: string, figures: Pick<Instrument, 'price_scale' | 'value_per_unit_minor' | 'lot_step' | 'min_lot'>,
  fill: InstrumentFill | null, spec: BrokerSpec, at: string,
): Instrument {
  return {
    account_id: accountId,
    symbol,
    ...figures,
    value_source: fill === null ? 'MT5' : 'MANUAL',
    confirmed_login: fill === null ? spec.account_login : null,
    fill_login: fill?.login ?? null,
    fill_ticket: fill?.ticket ?? null,
    fill_open_price_scaled: fill?.open_price_scaled ?? null,
    fill_close_price_scaled: fill?.close_price_scaled ?? null,
    fill_volume_lots_hundredths: fill?.volume_lots_hundredths ?? null,
    fill_profit_minor: fill?.profit_minor ?? null,
    spec_server: spec.server,
    spec_login: spec.account_login,
    spec_contract_value_per_unit_minor: spec.contract_value_per_unit_minor,
    spec_tick_value_per_unit_minor: spec.value_per_unit_minor,
    max_lot: spec.max_lot,
    spec_read_at: at,
    // A definition is the broker's figures; his frame (0094) is typed on Settings, never read from a terminal.
    risk_per_trade_bp: null,
    day_loss_max_bp: null,
    created_at: at,
    updated_at: at,
  }
}
