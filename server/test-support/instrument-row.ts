import type { BrokerSpec } from '../../shared/schemas/instrument-spec.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'

/**
 * **The parts of an `instruments` row a fixture written before migration 0027 never had** (INSTR-1).
 *
 * A row carried over by 0027 holds no reading of a terminal — all six `spec_` columns null — and belongs to an
 * account. The fixtures across `shared/` are that row, written out by hand in each test so the figures can be read
 * where they are asserted; these are the columns 0027 added, so each of them says them once.
 */
export const NO_READING = {
  spec_server: null,
  spec_login: null,
  spec_contract_value_per_unit_minor: null,
  spec_tick_value_per_unit_minor: null,
  max_lot: null,
  spec_read_at: null,
} as const satisfies Partial<Instrument>

/** No fill and no MetaTrader confirmation: what a SEEDED row carries. */
export const NO_EVIDENCE = {
  confirmed_login: null,
  fill_login: null,
  fill_ticket: null,
  fill_open_price_scaled: null,
  fill_close_price_scaled: null,
  fill_volume_lots_hundredths: null,
  fill_profit_minor: null,
} as const satisfies Partial<Instrument>

/** No risk frame: what every row reads until he types one (migration 0094, RISK-FRAME-1 — nobody seeds a frame, C14). */
export const NO_FRAME = { risk_per_trade_bp: null, day_loss_max_bp: null } as const satisfies Partial<Instrument>

/** An account id for a fixture that is parsed by `InstrumentSchema` and so needs a real UUID. Names no account. */
export const FIXTURE_ACCOUNT_ID = '0a0a0a0a-0000-4000-8000-00000000000a'

/**
 * **What a specification reading carries since INSTR-1**: the largest volume and the broker's server. The server is
 * the one his fixtures were measured on (`instrument-spec.test.ts` names it); 100 lots is the connector's own fixture
 * (`connector/tests/fake_mt5.py`), not a figure measured on his terminal.
 */
export const ALPARI_READING = { max_lot: 10_000, server: 'Alpari-MT5-Demo' } as const satisfies Partial<BrokerSpec>

/** A row without some of its columns — the row an older file, or a caller that forgot one, would hand over. */
export function withoutColumns<Row extends object, Column extends keyof Row>(row: Row, ...columns: Column[]): Omit<Row, Column> {
  return Object.fromEntries(Object.entries(row).filter(([column]) => !(columns as PropertyKey[]).includes(column))) as Omit<Row, Column>
}

/** A definition as a journal before 0094 holds it — for a test that writes one into an older schema. */
export function before0094(row: Instrument): Omit<Instrument, keyof typeof NO_FRAME> {
  return withoutColumns(row, 'risk_per_trade_bp', 'day_loss_max_bp')
}
