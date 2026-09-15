import { formatMinorForInput, parseMoneyToMinor } from '../../../../shared/money.ts'
import {
  decimalProblem,
  formatScaled,
  parseDecimalToScaled,
  parsePriceToScaled,
  type DecimalProblem,
} from '../../../../shared/price.ts'

/**
 * The edge where the risk form's text becomes integers, and back.
 *
 * **Every box on this form is a text input**, for CLAUDE.md rule 1's reason: `type="number"` hands
 * back a float, and a float on the path a price takes into the app is the defect the whole codebase
 * was built to avoid. `MoneyField` already set the precedent; this is the same rule at three more
 * scales.
 *
 * | box | scale | `4394.12` / `0.04` / `1.00` becomes |
 * |---|---|---|
 * | price | the instrument's `price_scale` | `439412` |
 * | volume | 100 — hundredths of a lot | `4` |
 * | risk percent | 100 — basis points, `1.00%` is `100` | `100` |
 * | risk money | `shared/money.ts` handles it, unchanged | `12550` |
 *
 * ## Everything here returns `null` rather than throwing
 *
 * The rest of the app parses on **submit**, where a refusal is a message beside a field. This form
 * parses on **every keystroke**, because the lot size has to appear as he types (Part 2 §11) — and
 * a half-typed number is not an error, it is someone still typing. So an unparseable box means
 * "nothing yet", the derived figures go quiet, and they come back on the next keystroke.
 *
 * The *messages* still exist: the save goes through the kind's own schema (D-046), which refuses a
 * price the DDL would refuse and says why, beside the field.
 */

/** Hundredths — the scale `volume_lots_hundredths` and `risk_pct_bp`-as-a-percentage share. */
export const HUNDREDTHS_SCALE = 100

/**
 * `4394.` is not a mistake, it is a person halfway through typing `4394.12`.
 *
 * Without this the derived figures blank for exactly one keystroke every time he types a decimal
 * point, which reads as the form flickering rather than as it working. The trailing separator
 * carries no digits, so dropping it changes no value.
 */
function withoutTrailingSeparator(text: string): string {
  return text.trim().replace(/[.,]$/, '')
}

/**
 * A price, a volume — anything where zero is not a value. `ScaledPriceSchema` and
 * `VolumeLotsSchema` are both `.positive()`, and the DDL CHECKs agree: a price of zero is not a
 * position on a chart and a volume of zero is not a trade.
 */
export function parsePositiveScaled(text: string, scale: number, subject: string): number | null {
  const value = parseScaledOrNull(text, scale, subject)
  return value === null || value <= 0 ? null : value
}

/** A risk percentage. Zero is legal here — `RiskPctBpSchema` is `.nonnegative()`. */
export function parseRiskPctBp(text: string): number | null {
  return parseScaledOrNull(text, HUNDREDTHS_SCALE, 'percentage')
}

/** An amount of money he typed into the risk box, through the one money parser (D-022). */
export function parseRiskMoneyMinor(text: string): number | null {
  if (withoutTrailingSeparator(text) === '') return null
  try {
    const minor = parseMoneyToMinor(withoutTrailingSeparator(text))
    return minor < 0 ? null : minor
  } catch {
    return null
  }
}

function parseScaledOrNull(text: string, scale: number, subject: string): number | null {
  const trimmed = withoutTrailingSeparator(text)
  if (trimmed === '') return null
  try {
    return parseDecimalToScaled(trimmed, scale, subject)
  } catch {
    return null
  }
}

/**
 * **Why a box that will not parse cannot simply stay quiet at save time.**
 *
 * Returning `null` while he types is right — a half-typed number is not a mistake. But the same
 * `null` at **submit** means the value is dropped, and it was dropped from a form he had filled in.
 * The browser found this on the day it was written: typing `4408.253` into a target on gold, which
 * is quoted to two decimals, left the digits sitting in the box, saved the card, and stored **no
 * target at all**. No error, no message, nothing on the card to say a number had gone missing.
 *
 * That is UX rule 4 — nothing is lost — and CLAUDE.md priority 2 in its quietest form. So each form
 * asks this before it builds a payload, and a box with text in it that is not a number refuses the
 * save and says why, beside the box. `ResultForm` already does exactly this for money; this is the
 * same guard at four more scales.
 *
 * Empty is not an error: an empty box is a value he does not have, which every column allows.
 */
export function explainScaled(text: string, scale: number, subject: string): string | null {
  const trimmed = withoutTrailingSeparator(text)
  if (trimmed === '') return null
  try {
    parseDecimalToScaled(trimmed, scale, subject)
    return null
  } catch (cause: unknown) {
    return cause instanceof Error ? cause.message : `Not a ${subject}: ${text}`
  }
}

/**
 * The same question for a price, through `parsePriceToScaled` so the message is the right one of
 * the two it distinguishes: *"not a price"* for letters, and *"this instrument is quoted to 2
 * decimal places"* for `4408.253` — which is the one he actually needs, because the digits are
 * fine and only the precision is wrong.
 */
export function explainPrice(text: string, priceScale: number): string | null {
  const trimmed = withoutTrailingSeparator(text)
  if (trimmed === '') return null
  try {
    parsePriceToScaled(trimmed, priceScale)
    return null
  } catch (cause: unknown) {
    return cause instanceof Error ? cause.message : `Not a price: ${text}`
  }
}

/**
 * **The same refusal as a fact**, for a language other than the parser's (D-164): what is wrong with the
 * box, and the text as the refusal should quote it. `null` exactly when `explainPrice`/`explainScaled`
 * would say nothing — empty, or a number that reads — because it asks the same question of the same
 * trimmed text. Unlike them it does not catch a broken scale: `decimalProblem` throws for one, and the
 * instruments table cannot hold one (`PriceScaleSchema`).
 */
export function refusalOf(text: string, scale: number): (DecimalProblem & { readonly text: string }) | null {
  const trimmed = withoutTrailingSeparator(text)
  if (trimmed === '') return null
  const found = decimalProblem(trimmed, scale)
  return found === null ? null : { ...found, text: trimmed }
}

/** A stored integer back into the box it came from. `null` is an empty box, not a zero. */
export function formatScaledOrEmpty(value: number | null, scale: number): string {
  return value === null ? '' : formatScaled(value, scale)
}

/** Money for an editable box — `formatMinorForInput`, never the grouping display form (D-037). */
export function formatMoneyOrEmpty(minor: number | null): string {
  return minor === null ? '' : formatMinorForInput(minor)
}

/**
 * An R:R for reading: `200` is `2.00`. Two decimals because that is all an R:R is ever read to, and
 * integer division because nothing in this file is allowed to become a float.
 */
export function formatRr(hundredths: number): string {
  return formatScaled(hundredths, HUNDREDTHS_SCALE)
}

/** A risk percentage for reading: `19` basis points is `0.19%`. */
export function formatPct(basisPoints: number): string {
  return `${formatScaled(basisPoints, HUNDREDTHS_SCALE)}%`
}

/** A lot size for reading: `4` hundredths is `0.04`. */
export function formatLots(hundredths: number): string {
  return formatScaled(hundredths, HUNDREDTHS_SCALE)
}
