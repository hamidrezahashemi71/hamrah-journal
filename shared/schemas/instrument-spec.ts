import { z } from 'zod'

import { CurrencySchema } from './primitives.ts'
import { PriceScaleSchema } from './instrument.ts'

/**
 * **What the broker says a symbol is, as the journal reads it** (day 19).
 *
 * Every number arrives an integer, converted once at the connector boundary with the exact-or-refuse
 * rule (`PHASE2_MT5_FILL_SPEC.md` §6). Nothing here is a float, and nothing here is written to the
 * `instruments` table by arriving.
 */

/**
 * **Two derivations of the same figure, and the reason both are carried.**
 *
 * `value_per_unit_minor` comes from the broker's tick value and tick size; `contract_value_per_unit_minor`
 * comes from its contract size. They describe the same quantity — account-currency minor units per 1.00
 * price unit per 1.00 lot — so they should be equal.
 *
 * **Measured on his terminal on 2026-09-21, both logins, they are not.** Alpari reports tick value 0.1 at
 * tick size 0.01, which is 1000, while reporting a 100-ounce contract, which is 10000. A real fill of his —
 * 0.02 lot, 4394.12 → 4389.41, $9.42 — says 10000. Nothing in `symbol_info` says which convention the tick
 * value used, so the connector sends both and the comparison below refuses. `PHASE2_MT5_FILL_SPEC.md` §6.1
 * wrote that rule as a hypothetical; this is it happening.
 */
export const BrokerSpecSchema = z.strictObject({
  /** The broker's own spelling of the symbol, not the journal's stricter one. */
  symbol: z.string().min(1).max(32),
  price_scale: PriceScaleSchema,
  /** From `trade_tick_value ÷ trade_tick_size × 100`. */
  value_per_unit_minor: z.int().positive(),
  /** From `trade_contract_size × 100`. The cross-check, never a fallback. */
  contract_value_per_unit_minor: z.int().positive(),
  lot_step: z.int().positive(),
  min_lot: z.int().positive(),
  /**
   * From `volume_max`, in hundredths of a lot (INSTR-1, D-481 …). Until 0027 this was deliberately not read — nothing
   * sized a position above what he typed. It is read now because a definition is the account's own and the sizing
   * panel shows it; it is still never a limit the journal enforces.
   */
  max_lot: z.int().positive(),
  /** The currency a profit is paid in. When it is not the account's, the tick value moves with a rate. */
  currency_profit: CurrencySchema,
  account_currency: CurrencySchema,
  /**
   * The login of the terminal that answered. Read from the same `account_info()` call as the currency,
   * so it cannot name a login other than the one these figures came from.
   *
   * It is here rather than fetched separately because a confirmation stores it (migration 0010), and a
   * login read by a second request could be a second account: he switches logins between sessions, which
   * is exactly how D-256 was found.
   */
  account_login: z.int().positive(),
  /** The broker's server, from the same `account_info()` call as the login — which broker's definition this is. */
  server: z.string().min(1).max(64).refine((name) => !name.includes(String.fromCharCode(0)), 'a server name holds no NUL'),
  /** `trade_tick_value_profit === trade_tick_value_loss`. False means there is no single value to store. */
  tick_value_symmetric: z.boolean(),
})

/**
 * **Four states, because a refusal is not a defect.**
 *
 * `absent` and `unreadable` are `TerminalReadingSchema`'s, and mean exactly what they mean there (D-241).
 * `refused` is new and load-bearing: the broker's own numbers can make an exact conversion impossible —
 * a volume step that is not a whole hundredth of a lot, a tick value that will not divide — and that is
 * the broker's specification being unusable, not this app answering wrongly. Folding it into `unreadable`
 * would put "the connector is broken" on screen for a case where nothing is broken, and D-241 keeps
 * `unreadable` for the case where something is.
 */
export const SpecReadingSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('absent'), reason: z.enum(['connector', 'terminal']) }),
  z.strictObject({ state: z.literal('unreadable'), detail: z.string() }),
  z.strictObject({ state: z.literal('refused'), detail: z.string() }),
  z.strictObject({ state: z.literal('present'), spec: BrokerSpecSchema }),
])

export type BrokerSpec = z.infer<typeof BrokerSpecSchema>
export type SpecReading = z.infer<typeof SpecReadingSchema>
