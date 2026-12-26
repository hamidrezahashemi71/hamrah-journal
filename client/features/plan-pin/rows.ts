import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { MAIN_PLAY_NAME, NO_SETUP_ID, type Setup } from '../../../shared/schemas/setup.ts'
import { getSetup, setupTitle } from '../../../shared/setups/index.ts'
import { ordersOfPlan } from '../cards/index.ts'
import { choiceName, planWhen } from '../cards/kinds/plan/planExtras.ts'
import { clipboardValueOf, COPY_FIELDS, type CopyField } from '../cards/risk/clipboardValue.ts'

/**
 * **What the plans panel shows of each open plan** (PIN-1, D-1005) — pure, so every figure it offers is tested as data.
 *
 * - **The list is the page's own**: `listOpenPlans`' answer, read by the day view (`useMonthData`), in its order. The panel
 *   decides nothing about which plans are open — a filled, withdrawn, missed or broker-closed plan is simply not in it.
 * - **Every number is `clipboardValueOf`'s** (D-207): exactly the string a press copies, the record un-scaled at the
 *   instrument's decimals — never a rendered figure. In MetaTrader's order (Volume · Price · SL · TP), as the order strip
 *   (D-545), so the paste stays mechanical. A symbol with no definition has no scale, so no figure of it is offered
 *   (scope-warden: «—», no state of its own).
 * - **Approximate only** — no entry, stop or target on the card, as a prep plan before its figures are typed (UX-8 A1:
 *   the approximate figures are words in its text). It offers nothing to copy, lots included: the brief's words.
 * - **A two-target plan is two rows, one per half** (PLAN-PARTS-2, D-1246): its own lots at its own target, the entry and the stop on
 *   both — the card's own order strips (`ordersOfPlan`). Never its total at the first target.
 * - **No money** of any kind — no balance, P&L or risk amount — so nothing the day page veils can appear (the brief).
 */
export interface PanelFigure {
  readonly field: CopyField
  /** What a press copies; null for an empty box, or a symbol with no definition — drawn «—», not a button. */
  readonly value: string | null
}

/** A play as he named it (`PLAY-1 v1`), «بدون پلی», or nothing chosen. */
export type PanelPlay = { readonly title: string } | null

export interface PanelRow {
  readonly id: string
  /** Which half of a two-target plan this row is — two rows of one plan share its `id`; null on a one-target plan's one row. */
  readonly half: 1 | 2 | null
  /**
   * The card's own name: his label for an either/or plan, else `Plan · XAUUSD · 10:42` (+ its day, if not today) — no longer
   * drawn (PANEL-2: the block's first line is `time · side · symbol · lots`), still the block's name for a screen reader.
   */
  readonly name: string
  /** When the plan was made: its clock time, its short day before it when it is not of today — the block's first word. */
  readonly time: string
  readonly play: PanelPlay
  readonly side: Card['direction']
  readonly symbol: string | null
  /** MetaTrader already holds its order (his Q3): marked, and still copyable. */
  readonly inMt5: boolean
  readonly approximate: boolean
  /** Empty when `approximate`. */
  readonly figures: readonly PanelFigure[]
}

export function panelRowsOf(
  plans: readonly Card[],
  instruments: readonly Instrument[],
  setups: readonly Setup[],
  today: string,
  /** A kind's name in the panel's language (`useKindName`) — the plan's own name when it has none of his. */
  nameOf: (kind: CardKindId) => string,
): PanelRow[] {
  return plans.flatMap((plan) => {
    const approximate = plan.entry_price_scaled === null && plan.stop_price_scaled === null && plan.target_price_scaled === null
    const instrument = definitionFor(instruments, plan.symbol)
    const orders = ordersOfPlan(plan)
    return orders.map((order, index): PanelRow => ({
      id: plan.id,
      half: orders.length === 1 ? null : index === 0 ? 1 : 2,
      name: choiceName({ ...plan, label: plan.scenario_label }, nameOf(plan.kind), today),
      time: planWhen(plan, today),
      play: playOf(plan.setup_id, setups),
      side: plan.direction,
      symbol: plan.symbol,
      inMt5: plan.mt5_ticket !== null,
      approximate,
      figures: approximate ? [] : COPY_FIELDS.map((field) => ({ field, value: instrument === null ? null : clipboardValueOf(field, order, instrument) })),
    }))
  })
}

/** How many rows the panel draws for these plans — what the window's height is asked by (`panelSizeOf`). */
export const rowCountOf = (plans: readonly Card[]): number => plans.reduce((count, plan) => count + ordersOfPlan(plan).length, 0)

/** A setup the list does not hold reads as its id, never as nothing — `setupName`'s rule. */
function playOf(id: string | null, setups: readonly Setup[]): PanelPlay {
  if (id === null) return null
  if (id === NO_SETUP_ID) return { title: MAIN_PLAY_NAME } // the built-in play (HOUG-1, D-1026)
  const setup = getSetup(setups, id)
  return { title: (setup === null ? null : setupTitle(setup)) ?? id }
}

/** What the panel can say of the page's two reads: a failure of either shows no number at all (D-1005). */
export type PanelRead = { readonly state: 'loading' } | { readonly state: 'failed' } | { readonly state: 'ready'; readonly rows: readonly PanelRow[] }

interface Read<T> {
  readonly data: T | null
  readonly error: string | null
}

/**
 * The page's reads keep their last answer while a re-read fails (`useResource`), so a failed re-read must not leave the
 * old numbers on offer: a withdrawn plan's stop pasted into MetaTrader is the expensive failure. Failed wins.
 */
export function panelReadOf(
  plans: Read<readonly Card[]>,
  instruments: Read<readonly Instrument[]>,
  setups: readonly Setup[],
  today: string,
  nameOf: (kind: CardKindId) => string,
): PanelRead {
  if (plans.error !== null || instruments.error !== null) return { state: 'failed' }
  if (plans.data === null || instruments.data === null) return { state: 'loading' }
  return { state: 'ready', rows: panelRowsOf(plans.data, instruments.data, setups, today, nameOf) }
}
