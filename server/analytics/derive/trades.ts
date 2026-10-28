import { contextAt } from '../../../shared/day-context/alignment.ts'
import { rHundredthsOf, tradeExcursion } from '../../../shared/excursion.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import { riskForVolumeMinor, type InstrumentSpec } from '../../../shared/risk.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { TradeFactV4 } from '../../../shared/schemas/day-review.ts'
import { brokerWall } from '../../../shared/trade-stamps/broker-wall.ts'
import { tradeStamps, type TradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import { initialRiskMinor } from '../../../shared/trade-outcome.ts'
import { setupName } from '../../domain/day-export/csv.ts'
import { STAMP_COLUMNS, stampCells } from '../../domain/day-export/stamp-text.ts'
import type { DayReviewInput } from '../../domain/day-review/input.ts'
import { tradeFacts } from '../../domain/day-review/trades.ts'
import { blankToNull, hundredthsCell, moneyCell, type Cells } from './cells.ts'

const HUNDREDTHS = 100

/**
 * **The derived columns of the day's trades, keyed by card id** (D-793). Every figure is the one the card shows, from the
 * function that shows it — `tradeFacts` (net, R, excursion, setup), `tradeStamps`, `contextAt`, `brokerWall` — so the
 * export cannot disagree with the card or with `trades.csv`. Nothing is worked out a second way here; the two figures
 * this adds are the money of the excursion beside its R (R5) and the capture ratio, both in integers.
 */
export function deriveTrades(input: DayReviewInput): Map<string, Cells> {
  const stamps = tradeStamps(input.stamps)
  const rows = new Map<string, Cells>()
  for (const fact of tradeFacts(input).rows) {
    const card = input.cards.find((one) => one.id === fact.card_id)
    if (card === undefined) throw new Error(`trade ${fact.card_id} has facts but no card of the day`)
    rows.set(card.id, tradeCells(card, fact, stamps.get(card.id) ?? null, input))
  }
  return rows
}

function tradeCells(card: Card, fact: TradeFactV4, stamps: TradeStamps | null, input: DayReviewInput): Cells {
  const instrument = definitionFor(input.instruments, card.symbol) ?? undefined
  const excursion = tradeExcursion(card)
  const stampText = stampCells(stamps)
  return {
    state: fact.state,
    risk_at_entry: moneyCell(initialRiskMinor(card, instrument)),
    net: moneyCell(fact.net_minor),
    r: hundredthsCell(fact.r_hundredths),
    mfe_money: moneyCell(excursion === null ? null : moveMinor(card, excursion.mfe_move_scaled, instrument)),
    mfe_r: hundredthsCell(fact.mfe_r_hundredths),
    mae_money: moneyCell(excursion === null ? null : moveMinor(card, excursion.mae_move_scaled, instrument)),
    mae_r: hundredthsCell(fact.mae_r_hundredths),
    capture_pct: hundredthsCell(capturePctHundredths(fact.r_hundredths, fact.mfe_r_hundredths)),
    broker_day: brokerWall(card, input.stamps.offsets).brokerDay,
    setup: blankToNull(setupName(input.setups, fact.setup_id)),
    ...Object.fromEntries(STAMP_COLUMNS.map((column, index) => [column, blankToNull(stampText[index] ?? '')])),
    entry_source: stamps?.entry_source ?? null,
    alive_tomorrow: stamps?.alive_tomorrow ?? null,
    setup_outside: stamps === null ? null : stamps.setup_outside ? 'Y' : 'N',
    context_in_force: contextAt(input.contexts, Date.parse(card.occurred_at))?.context ?? null,
  }
}

/**
 * **The money of a price move from the entry, at the trade's volume** — `riskForVolumeMinor`'s own arithmetic, the
 * function risk at entry comes from, with the move's sign kept (R5: an R beside its money). Null where risk would be:
 * no entry, no volume, or no definition to price the symbol by.
 */
function moveMinor(card: Card, moveScaled: number, instrument: InstrumentSpec | undefined): number | null {
  const { entry_price_scaled: entry, volume_lots_hundredths: volume } = card
  if (instrument === undefined || entry === null || volume === null) return null
  const magnitude = riskForVolumeMinor({ instrument, entryScaled: entry, stopScaled: entry - moveScaled, volumeLotsHundredths: volume })
  return moveScaled < 0 && magnitude !== 0 ? -magnitude : magnitude
}

/**
 * **Realised R over the best R reached, as a percentage in hundredths** (`8532` is 85.32 %) — `rHundredthsOf`'s
 * rounding, half away from zero. Null when either is unknown, or when the trade never went his way: there is no
 * favourable move to have kept a share of, and a ratio over zero is not a number (no NaN, ever).
 */
export function capturePctHundredths(rHundredths: number | null, mfeRHundredths: number | null): number | null {
  if (rHundredths === null || mfeRHundredths === null || mfeRHundredths <= 0) return null
  return rHundredthsOf(rHundredths * HUNDREDTHS, mfeRHundredths)
}
