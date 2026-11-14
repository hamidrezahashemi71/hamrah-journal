import { pnlEffectMinor } from './card-kinds/balance.ts'
import { riskForVolumeMinor, type InstrumentSpec } from './risk.ts'
import type { Card } from './schemas/card.ts'

/**
 * **How a trade ended — derived on display, never stored** (UX-2, D-382).
 *
 * A `#trade` says what was taken; the cards that settle it (`settles_card_id`, D-330) say what it came to, one per
 * closing deal, so a partial close is several. This puts the two together for the trade's own card.
 *
 * - **Net** is the whole trade (owner's ruling, 2026-10-10): every settling card's net plus the trade's own entry
 *   commission and swap. Each card is priced by `pnlEffectMinor`, the registry's one pricing (D-332, D-349) — so this
 *   names no kind, a cost not recorded is dropped and never read as zero, and the figure cannot disagree with what the
 *   same cards did to the balance.
 * - **R** is that net over the **initial** risk: the risk of `stop_price_scaled`, which is "stop when set" (D-375).
 *   With no stop there is no initial risk and R is `null` — shown as "—", never computed from another stop.
 *   This file must not name the shown-only stops; `shared/stops/shown-only-stops.test.ts` holds that (D-378).
 *
 * It cannot tell a partial close from a full one — the closed volume is not stored — so it lists the closes and
 * claims nothing about what is left open.
 */
export type OutcomeTrade = Pick<
  Card,
  'id' | 'kind' | 'profit_minor' | 'loss_minor' | 'commission_minor' | 'swap_minor' | 'amount_minor' | 'entry_price_scaled' | 'stop_price_scaled' | 'volume_lots_hundredths'
>

export type SettlingCard = Pick<
  Card,
  'id' | 'kind' | 'profit_minor' | 'loss_minor' | 'commission_minor' | 'swap_minor' | 'amount_minor' | 'mt5_broker_time' | 'occurred_at' | 'day'
>

export interface OutcomeClose {
  readonly id: string
  /** The broker's own stamp of the close, when a sync wrote the card; his clock's instant otherwise. */
  readonly broker_time: string | null
  readonly occurred_at: string
  readonly day: string
  /** `null` when the settling card moves no profit or loss. */
  readonly net_minor: number | null
}

export type TradeOutcome =
  | { readonly state: 'open' }
  | {
      readonly state: 'closed'
      readonly closes: readonly OutcomeClose[]
      readonly net_minor: number
      /** Net ÷ initial risk in hundredths (`-53` is −0.53 R); `null` with no initial stop or no risk to divide by. */
      readonly r_hundredths: number | null
    }

const HUNDREDTHS = 100

export function tradeOutcome(
  trade: OutcomeTrade,
  settling: readonly SettlingCard[],
  instrument: InstrumentSpec | undefined,
): TradeOutcome {
  if (settling.length === 0) return { state: 'open' }

  const closes = settling.map((card) => ({
    id: card.id,
    broker_time: card.mt5_broker_time,
    occurred_at: card.occurred_at,
    day: card.day,
    net_minor: pnlEffectMinor(card),
  }))
  // Dropped when a card moves nothing, never counted as a zero it did not record (D-332's `flatMap`).
  const moved = [pnlEffectMinor(trade), ...closes.map((close) => close.net_minor)].flatMap((minor) =>
    minor === null ? [] : [minor],
  )
  const net = moved.reduce((total, minor) => total + minor, 0)

  return { state: 'closed', closes, net_minor: net, r_hundredths: rHundredths(net, initialRiskMinor(trade, instrument)) }
}

/** The risk of the stop when set — the only stop R is ever measured against. `null` when any part is missing. */
export function initialRiskMinor(trade: OutcomeTrade, instrument: InstrumentSpec | undefined): number | null {
  const { entry_price_scaled: entry, stop_price_scaled: stop, volume_lots_hundredths: volume } = trade
  if (instrument === undefined || entry === null || stop === null || volume === null) return null
  return riskForVolumeMinor({ instrument, entryScaled: entry, stopScaled: stop, volumeLotsHundredths: volume })
}

/**
 * Rounded half away from zero, so a loss and a profit of the same size read as the same multiple. Exported as the one
 * rounding of an R: a risk typed afterwards (PLAYS-1C, `r-basis.ts`) and the screen's preview of it divide by this —
 * this file itself never reads that risk (`typed-risk-apart.test.ts`).
 */
export function rHundredths(netMinor: number, riskMinor: number | null): number | null {
  if (riskMinor === null || riskMinor <= 0) return null
  const scaled = Math.abs(netMinor) * HUNDREDTHS
  if (!Number.isSafeInteger(scaled)) throw new Error(`net ${String(netMinor)} is too large to express as a multiple of risk`)
  const magnitude = Math.round(scaled / riskMinor)
  // A small loss that rounds to nothing is `0`, not the `-0` a negative sign would make of it.
  return netMinor < 0 && magnitude !== 0 ? -magnitude : magnitude
}
