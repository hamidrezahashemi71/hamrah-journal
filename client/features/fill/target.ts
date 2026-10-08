import { kindFilledFrom } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { planForDeal } from '../../../shared/deal-offers.ts'
import type { PlanFill } from '../../../shared/terminal-fill.ts'
import type { TradeFill } from '../../../shared/trade-fill.ts'

/**
 * **What the card dialog is asked to open when a fill control is pressed** — the mirror of
 * `record.ts`'s `RecordTarget`, and pure for the same reason.
 *
 * Like that one, it **names no kind**. The kind is read off the registry from the namespace the row came
 * from (`kindFilledFrom`), so a `DEAL:` row opening a `#trade` in a later session needs no edit here and
 * no `switch` anywhere — rule 7, and `no-kind-literals.test.ts` would refuse the alternative.
 */
export interface FillTarget {
  readonly mode: 'fill'
  /** The kind being written — read off the registry, never spelled here. */
  readonly kind: CardKindId
  /** The numbers, the ticket and the source. The form shows them; he saves them. */
  readonly fill: PlanFill
}

/**
 * The dialog target for this fill, or null when no kind takes rows of that namespace.
 *
 * `null` is unreachable from the panel today — it only offers rows whose namespace a kind claims — but it
 * is the honest return rather than a throw: the registry is the authority, and a caller that asks about a
 * namespace nothing takes deserves "nothing takes it", not a crash.
 */
export function fillTargetFor(fill: PlanFill): FillTarget | null {
  // Named `filled`, not `kind`: in this codebase `kind` means *card kind*, and the lint rule guarding
  // the registry rightly objects to a comparison on a binding of that name. `record.ts` reads the same
  // way for the same reason.
  const filled = kindFilledFrom(fill.namespace, 'opening')
  return filled === null ? null : { mode: 'fill', kind: filled.id, fill }
}


/**
 * **What the dialog is asked to open when a DEAL's control is pressed** (day 21B).
 *
 * A separate target from `FillTarget` rather than a widened one, because what rides beside the payload is
 * different: a plan carries `plan_source`, and a trade carries what the broker charged, the broker's own
 * stamp, and the link to the plan it answers. One target with half its fields unused on each branch would
 * be the boolean-prop soup rule (`CLAUDE.md` rule 12) applied to a discriminated union.
 */
export interface DealFillTarget {
  readonly mode: 'deal-fill'
  /** Read off the registry from the `DEAL` namespace, never spelled here — rule 7. */
  readonly kind: CardKindId
  readonly fill: TradeFill
  /**
   * The `#plan` this execution answers, or null when the journal has none.
   *
   * **This is §13.2 finally costing nothing:** the plan holds the terminal's own pre-fill numbers and the
   * trade holds what actually filled, so the difference between them is slippage, recorded without anyone
   * typing it. It is the first thing in this project that measures execution rather than intention.
   */
  readonly fromPlanCardId: string | null
}

/**
 * **The plan a deal belongs to** — moved to `shared/deal-offers.ts` on 23A-2, where the day sync's engine
 * reaches the same rule; re-exported so this module's callers and tests are unchanged.
 */
export { planForDeal }

/** The dialog target for a deal, or null when no kind takes a `DEAL:` row. */
export function dealFillTargetFor(fill: TradeFill, plans: readonly Card[]): DealFillTarget | null {
  const filled = kindFilledFrom('DEAL', 'opening')
  if (filled === null) return null
  return { mode: 'deal-fill', kind: filled.id, fill, fromPlanCardId: planForDeal(fill, plans)?.id ?? null }
}

/**
 * **What a deal's form opens with**: the deal's numbers, plus what the broker charged and its own stamp
 * (day 23A). The form only *shows* those three — the dialog writes them from the fill, write-once — so a
 * seed carrying them changes nothing that is saved, and lets the form say what will be.
 */
export function dealSeed(target: DealFillTarget | undefined): Partial<Card> | undefined {
  if (target === undefined) return undefined
  const { fill } = target
  return { ...fill.seed, commission_minor: fill.commission_minor, swap_minor: fill.swap_minor, mt5_broker_time: fill.broker_time }
}
