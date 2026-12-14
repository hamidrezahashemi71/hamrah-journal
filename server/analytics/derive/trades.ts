import { closingResults, moodAfter } from '../../../shared/after-result/closing.ts'
import { contextAt } from '../../../shared/day-context/alignment.ts'
import { gatesAt } from '../../../shared/day-mood/gates-at.ts'
import { rHundredthsOf, tradeExcursion } from '../../../shared/excursion.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import { entryDistanceOf, entryFarOf } from '../../../shared/plan-build/entry-far.ts'
import { riskForVolumeMinor, type InstrumentSpec } from '../../../shared/risk.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { TradeFactV4 } from '../../../shared/schemas/day-review.ts'
import { brokerWall } from '../../../shared/trade-stamps/broker-wall.ts'
import { tradeStamps, type StampInput, type TradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import { rBasisOf, rMissingOf } from '../../../shared/r-basis.ts'
import { recordedCosts } from '../../../shared/trade-costs.ts'
import { initialRiskMinor, rHundredths, tradeOutcome } from '../../../shared/trade-outcome.ts'
import { setupName, setupParts } from '../../domain/day-export/csv.ts'
import { STAMP_COLUMNS, stampCells } from '../../domain/day-export/stamp-text.ts'
import type { DayReviewInput } from '../../domain/day-review/input.ts'
import { tradeFacts } from '../../domain/day-review/trades.ts'
import type { AccountReads } from './account.ts'
import { blankToNull, hundredthsCell, moneyCell, type Cells } from './cells.ts'
import { DatasetIncoherent } from '../dataset-error.ts'

const HUNDREDTHS = 100

/**
 * **The derived columns of the day's trades, keyed by card id** (D-793). Every figure is the one the card shows, from the
 * function that shows it — `tradeFacts` (net, R, excursion, setup), `tradeStamps`, `contextAt`, `brokerWall` — so the
 * export cannot disagree with the card or with `trades.csv`. Nothing is worked out a second way here; the two figures
 * this adds are the money of the excursion beside its R (R5) and the capture ratio, both in integers. STATS-1A added,
 * after `actor`, the rows that stood at the fill (`gatesAt`) and when the trade closed (`tradeOutcome`'s closes);
 * STATS-1B the fill against its plan's own derivation (`planBuildCells`, PLAN-3's functions).
 */
export function deriveTrades(input: DayReviewInput, account: AccountReads): Map<string, Cells> {
  const stamps = tradeStamps(input.stamps)
  const closedBy = closingCardOf(input.stamps)
  const rows = new Map<string, Cells>()
  for (const fact of tradeFacts(input).rows) {
    const card = input.cards.find((one) => one.id === fact.card_id)
    if (card === undefined) throw new DatasetIncoherent(`trade ${fact.card_id} has facts but no card of the day`)
    // PLAY-1A (D-991): the play is the setup's name — of the setup `setup` spells, its own or its leg 1's.
    const play = setupParts(input.setups, fact.setup_id)
    rows.set(card.id, {
      ...tradeCells(card, fact, stamps.get(card.id) ?? null, input), ...fillCells(card, input, account), ...planBuildCells(card, input, account),
      setup_name: blankToNull(play.name), setup_version: blankToNull(play.version),
      ...rBasisCells(card, fact, input),
      ...costCells(card, input),
      // HOUG-1 (D-1024): «حالت الان؟» at its position's closing result — on the first leg, beside `entry_trigger`.
      mood_after: moodAfterOf(closedBy.get(card.id), account),
      // SETUP-BULK-1 (D-1187): no play, no answer — empty, never N.
      setup_named_after_close: fact.setup_id === null ? null : account.namedAfterClose.has(card.id) ? 'Y' : 'N',
    })
  }
  return rows
}

/** Each position's closing result, by its first leg's id (`closingResults`, from the stamps' own window — the closes of any day). */
function closingCardOf(window: StampInput): ReadonlyMap<string, StampInput['settling'][number]> {
  const found = new Map<string, StampInput['settling'][number]>()
  for (const [resultId, legId] of closingResults(window.trades, window.settling)) {
    const result = window.settling.find((card) => card.id === resultId)
    if (result !== undefined) found.set(legId, result)
  }
  return found
}

/** The first mood on the closing result's tab at or after it (`moodAfter`) — the mood read from the whole account's rows. */
const moodAfterOf = (result: StampInput['settling'][number] | undefined, account: AccountReads): string | null =>
  result === undefined ? null : (moodAfter(account.moods, result)?.mood ?? null)

/**
 * **What each R stands on, why a trade has none, and a risk typed afterwards** (PLAYS-1C, D-1001, D-1003). `r` is the
 * fact's, untouched; the typed R is its own cell, by `r`'s own rounding, and only on a closed trade — `rBasisOf` names
 * which of the two the trade's R is, a recorded stop always first.
 */
function rBasisCells(card: Card, fact: TradeFactV4, input: DayReviewInput): Cells {
  const typedR = fact.state === 'closed' && fact.net_minor !== null && card.risk_typed_minor !== null ? rHundredths(fact.net_minor, card.risk_typed_minor) : null
  return {
    risk_typed: moneyCell(card.risk_typed_minor),
    r_basis: rBasisOf(card, fact.r_hundredths, typedR),
    r_missing: rMissingOf(card, initialRiskMinor(card, definitionFor(input.instruments, card.symbol) ?? undefined)),
    r_typed: hundredthsCell(typedR),
  }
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
    context_source_in_force: contextAt(input.contexts, Date.parse(card.occurred_at))?.source ?? null,
  }
}

/** **What the broker charged it** (UX-10B item 7, D-1018): the trade's own and its live closes', as far as recorded. */
function costCells(card: Card, input: DayReviewInput): Cells {
  const costs = recordedCosts(card, input.settling.filter((one) => one.settles_card_id === card.id))
  return { swap: moneyCell(costs.swap_minor), commission: moneyCell(costs.commission_minor) }
}

/**
 * **What stood at the fill, and when it closed** (STATS-1A, D-894, D-895):
 * - `gates_at_fill`: the sizing panel's rows that stood at the fill (`gatesAt`) — the tab's moods and «پایان روز», his
 *   urge marks, the entry type of the live plan it was recorded from — by his rules as they stand. Empty: none stood.
 * - `closed_at` / `closed_day`: the last settling card's instant and the day it is filed under; empty while open.
 */
function fillCells(card: Card, input: DayReviewInput, account: AccountReads): Cells {
  const plan = card.from_plan_card_id === null ? undefined : input.linkedPlans.find((one) => one.id === card.from_plan_card_id)
  const gates = gatesAt(new Date(card.occurred_at), {
    moods: input.moods, endMoods: account.settings.end_moods, dayEndAt: input.dayEnd?.ended_at ?? null,
    missedAts: account.urgeMarks, missedUrgeMinutes: account.settings.missed_urge_minutes, entryType: plan?.entry_type ?? null,
  })
  const outcome = tradeOutcome(card, input.settling.filter((one) => one.settles_card_id === card.id), definitionFor(input.instruments, card.symbol) ?? undefined)
  const last = outcome.state === 'open' ? undefined : [...outcome.closes].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at)).at(-1)
  return { gates_at_fill: blankToNull(gates.join(' ')), closed_at: last?.occurred_at ?? null, closed_day: last?.day ?? null }
}

/**
 * **The fill against the plan's own derivation** (STATS-1B, D-905, D-906) — what Jeff's 2×2 and the skill scores read:
 * - `entry_level_atr` / `entry_far`: the fill's distance from the level the plan was built on, in that plan's ATR, by
 *   PLAN-3's own two functions; `entry_far` by his K as it stands. Only a plan «ساخت #plan» built keeps a level and an
 *   ATR, and only one of the trade's own symbol has a price on its scale — anything else cannot be judged: empty.
 * - `panel_lots`: the sizing panel's lots the built plan kept.
 */
function planBuildCells(card: Card, input: DayReviewInput, account: AccountReads): Cells {
  const plan = card.from_plan_card_id === null ? undefined : input.linkedPlans.find((one) => one.id === card.from_plan_card_id)
  const sources = plan?.plan_sources ?? null
  const own = sources !== null && sources.symbol === card.symbol ? sources : null
  const distance = entryDistanceOf(card.entry_price_scaled, own)
  return {
    entry_level_atr: hundredthsCell(distance),
    entry_far: distance === null ? null : entryFarOf(card.entry_price_scaled, own, account.settings.entry_far_atr_hundredths) === null ? 'N' : 'Y',
    panel_lots: own?.lots_hundredths == null ? null : hundredthsCell(own.lots_hundredths),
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
