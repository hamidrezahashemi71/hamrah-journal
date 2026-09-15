import { hasPosition } from '../../../../shared/card-kinds/position.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import type { CardPayload, CardSeed } from '../kinds/types.ts'
import type { Words } from '../../../app/locale/words.ts'
import type riskEn from './locale/en.ts'
import type { PositionForm } from './PositionForm.tsx'
import type { Direction, RiskDraft } from './types.ts'
import type { RiskTexts } from './useRiskDraft.ts'

/**
 * How each box refuses, in the page's language (D-164) — the risk locale's `refuse` words, handed in by
 * the form that renders the boxes, so this file stays pure and says nothing in any language itself.
 */
type Refusals = Words<typeof riskEn>['refuse']

/**
 * **What a position form shows, sends and refuses** — the pure half of `PositionForm.tsx`, moved here
 * unchanged on 11c″ when that file passed 480 lines. Nothing in this file holds state or renders.
 */

/**
 * **The Symbol box shows what the save writes, and nothing else.** D-101's twin, 11c″.
 *
 * D-101 was a value he chose being discarded. This was a value he never chose being displayed: a new
 * plan opened with `XAUUSD` in the box, and if no position control was touched the card saved with no
 * symbol and reopened as `—`. The screen was the one that lied. It is not cosmetic — a stored price is
 * an integer whose meaning *is* the symbol (`439412` is 4394.12 or 4.39412 depending on it, D-088).
 *
 * - `working` — the instrument prices are parsed against while he types: the one he chose, else the
 *   single instrument. It exists before he has touched anything, so the first keystroke in Entry
 *   already has a scale.
 * - `shown` — `working` when the card has a position, **null when it does not**. This is the value
 *   the box displays and the value `positionPayload` writes; there is no second one to drift.
 *
 * Deriving the default here at render, rather than capturing `instruments[0]` in state when the form
 * opens, also closes a quieter gap: the instruments table loads asynchronously, and a dialog opened
 * before it arrived kept a null symbol for its whole life.
 */
export function resolveSymbol({
  hasPosition,
  chosen,
  instruments,
}: {
  hasPosition: boolean
  chosen: string | null
  instruments: readonly Pick<Instrument, 'symbol'>[]
}): { working: string | null; shown: string | null } {
  const working = chosen ?? instruments[0]?.symbol ?? null
  return { working, shown: hasPosition ? working : null }
}

/**
 * Whether a saved card already carries a position — so that editing only its prose does not strip
 * one it had.
 *
 * Every column is checked, not just the prices, for the same reason `hasPosition` is tracked rather
 * than inferred: a card saved with a direction and no prices is a card with a direction, and the
 * edit that fixes a typo in its note must not be what deletes it.
 *
 * **The list is `POSITION_FACT_COLUMNS`, shared with `listOpenPlans`** (11d) — so the form's "this
 * card has a position" and the strip's "this plan is working" cannot come to mean different things.
 */
export function cardHasPosition(card: Card | CardSeed): boolean {
  return hasPosition(card)
}

/**
 * **What the position boxes show: nothing, until the card has a position — then exactly what saves.**
 * D-120, decided in `ADDENDUM_display_vs_record.md` §3.
 *
 * D-114 settled this for Symbol; this is the same rule for the two fields that carry a default of
 * their own. On a card with no position the Direction box sat on `Long` and the Risk % box on `1.00`,
 * and the save wrote neither — the screen asserting something the trader never said. The moment any
 * position field takes a value, `hasPosition` flips and the seeds appear, and they are what is written.
 *
 * - `direction` — null, shown as `—`.
 * - `riskPct` and `riskMoney` — empty. Both describe the same request, so both are blank together.
 *
 * **The draft is not touched**, only what is shown of it: the first keystroke in Entry still needs the
 * 1.00% seed to size from, and has it. The prices are not blanked here because an untouched card has
 * none, and a card whose position was taken off by Symbol's `—` had them emptied by `reset` already.
 *
 * Pure, so the rule is a unit test rather than something only a browser can see (D-034).
 */
export function shownPosition(
  risk: { readonly draft: Pick<RiskDraft, 'direction'>; readonly texts: RiskTexts },
  hasPosition: boolean,
): { direction: Direction | null; texts: RiskTexts } {
  if (hasPosition) return { direction: risk.draft.direction, texts: risk.texts }
  return { direction: null, texts: { ...risk.texts, riskPct: '', riskMoney: '' } }
}

export function valuesOf(texts: RiskTexts, symbol: string | null, direction: Direction | null): Record<string, string> {
  return {
    symbol: symbol ?? '',
    direction: direction ?? '',
    entry: texts.entry,
    stop: texts.stop,
    target: texts.target,
    volume: texts.volume,
    riskPct: texts.riskPct,
  }
}

/**
 * The position columns this form is sending, or all-null when the card has no position on it.
 *
 * **A card with no position writes no position.** A plan that is still only words — *"waiting for
 * London"* — must not silently acquire a symbol and a direction it never had, because a month later
 * that reads as a position he planned. So the whole group travels together.
 *
 * ## What "has a position" means, and the SEVERE that got this wrong
 *
 * The first cut answered it from the draft: *are any of entry, stop, target or volume filled in?*
 * `data-integrity-reviewer` found the hole. **`direction` and `risk_pct_bp` are position columns a
 * person can set with no price typed at all** — the direction is a dropdown that is never
 * "unparseable", and the risk percentage is a box of its own on a plan. Flip the direction to
 * SHORT, or type `2.00` into Risk %, save with no prices yet, and both were nulled on the way out:
 * no error, no message, nothing on the card.
 *
 * That is D-097's defect one layer up, and it is the more insidious layer — D-097 at least had a
 * value the parser could object to. Here the values were perfectly valid and were dropped by a
 * question that never asked about them.
 *
 * So the question is now **"has he touched the position at all?"**, tracked as it happens
 * (`hasPosition` on the form) rather than reconstructed afterwards from what happens to be filled
 * in. It is the same shape as `targetTouched`, for the same reason: what the human did is a fact
 * about this editing session that cannot be inferred from the values left behind.
 *
 * `balance_at_plan_minor` is absent because it is the server's (D-087): written once, on create,
 * from the balance the server derives. A client-supplied one would be a number the app never
 * computed sitting in the denominator of every percentage that card ever shows.
 */
export function positionPayload(position: PositionForm): Partial<CardPayload> {
  const { draft, symbol } = position

  if (!position.hasPosition) {
    return {
      symbol: null,
      direction: null,
      entry_price_scaled: null,
      stop_price_scaled: null,
      target_price_scaled: null,
      volume_lots_hundredths: null,
      risk_input_mode: null,
      risk_pct_bp: null,
    }
  }

  return {
    symbol,
    direction: draft.direction,
    entry_price_scaled: draft.entryScaled,
    stop_price_scaled: draft.stopScaled,
    target_price_scaled: draft.targetScaled,
    volume_lots_hundredths: draft.volumeLotsHundredths,
    risk_input_mode: draft.riskInputMode,
    risk_pct_bp: draft.riskPctBp,
  }
}

/**
 * **Boxes that have something in them which is not a number.** Found in a browser, not by a test.
 *
 * While he types, an unparseable box is simply "nothing yet" — a half-typed number is not a
 * mistake, and blanking the derived figures for a keystroke is the honest thing to do. At **save**
 * time the same `null` means something completely different: the value is being dropped.
 *
 * Typing `4408.253` into a target on gold — quoted to two decimals — left the digits sitting in the
 * box, saved the card, and stored **no target at all**. Nothing said so, on screen or on the card.
 * Every test passed: the payload was valid, because a null target is valid. That is UX rule 4 in
 * its quietest form, and the sixth session running that a browser has found what the suite could
 * not.
 *
 * Keyed by **column name**, so the message lands beside the box that caused it — the same shape
 * `fieldErrors` produces, and the same guard `ResultForm` already runs over its two money boxes.
 */
export function positionErrors(position: PositionForm, refuse: Refusals): Record<string, string> {
  const scale = position.instrument?.price_scale ?? 100
  const { texts } = position

  const found: Record<string, string> = {}
  const note = (column: string, message: string | null): void => {
    if (message !== null) found[column] = message
  }

  note('entry_price_scaled', refuse.price(texts.entry, scale))
  note('stop_price_scaled', refuse.price(texts.stop, scale))
  note('target_price_scaled', refuse.price(texts.target, scale))
  note('volume_lots_hundredths', refuse.volume(texts.volume))
  // A risk percentage that will not parse is stored as 0% otherwise — a card recording that he
  // planned to risk nothing, which is not what he typed.
  note('risk_pct_bp', refuse.percentage(texts.riskPct))

  return found
}

/**
 * **A trade stores the risk of the size it sent — and when no size was sent, no risk.**
 *
 * `data-integrity-reviewer`, 11c′. A trade's `risk_pct_bp` means *what the volume he really sent came
 * to* (D-083), and the form keeps it in step as the volume is typed. But the draft opens seeded at the
 * plan default of 1.00%, so a trade saved with an entry and a stop and **no volume** stored
 * `risk_pct_bp = 100` and `risk_input_mode = PERCENT` — a risk nobody chose and no trade ran, on a
 * form that never shows either value. It is the non-zero cousin of absence-as-zero, which the guard
 * names as outside its reach, and it is exactly the column the plan-versus-trade comparison will read.
 *
 * `TradeForm` runs this and `PlanForm` does not: on a plan the same 1.00% is on screen in the Risk %
 * box, so it is a value he can see and change rather than one invented behind his back.
 */
export function riskOfTheSizeSent(payload: Partial<CardPayload>): Partial<CardPayload> {
  /**
   * **A size, and an entry and a stop to measure it between** — the same three things the risk
   * calculation itself needs (`realisedRiskMinor`). `data-integrity-reviewer`, 11c″: the first cut asked
   * only whether a volume was sent, but a volume with no stop has no risk to measure, and the VOLUME
   * edit then leaves the percentage at the 1.00% seed while the read-out correctly shows none. That
   * seed was stored — on a trade whose stop was cleared, and on one recorded from a plan saved without
   * a stop, whose seed carries the volume and deliberately not the percentage.
   */
  const present = (value: number | null | undefined): boolean => value !== null && value !== undefined
  const measured =
    present(payload.volume_lots_hundredths) &&
    present(payload.entry_price_scaled) &&
    present(payload.stop_price_scaled)
  return measured ? payload : { ...payload, risk_pct_bp: null, risk_input_mode: null }
}

/**
 * **An empty Risk % box on a card that has a position refuses the save** — for the form that
 * renders that box, which is why this is its own function rather than a line in `positionErrors`.
 *
 * While he types, `useRiskDraft` reads an empty box as zero: the recomputation needs a number, and
 * the box with the caret keeps its own (empty) text, so nothing false is on screen. At save the same
 * zero would be stored as *"planned to risk 0%"* — a number he never typed, and the reopened card
 * would show `0.00` where he left a blank. That is D-101's class exactly: absence wearing a value
 * the schema accepts (`RiskPctBpSchema` allows zero, legitimately). Found by the absence-as-zero
 * guard on 11c′, which is the only reason it was looked at.
 *
 * `PlanForm` runs it and `TradeForm` does not: a trade has no risk box — its percentage is derived
 * from the volume he typed (D-083) — so a refusal there would name a field that is not on screen.
 */
export const BLANK_RISK_REFUSAL = 'Enter the risk as a percentage — an empty box would be saved as 0%.'

export function blankRiskError(position: PositionForm): Record<string, string> {
  if (!position.hasPosition || position.texts.riskPct.trim() !== '') return {}
  return { risk_pct_bp: BLANK_RISK_REFUSAL }
}
