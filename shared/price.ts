/**
 * Instrument prices, at the two edges where they stop being integers.
 *
 * The mirror of `shared/money.ts`, and for the same reason: between these two functions a price is
 * an integer and nothing else. What differs is the scale. Money is always hundredths; a price is
 * scaled by **its instrument**, because gold trades at 4394.12 and EURUSD at 1.16752, and a single
 * fixed scale would silently truncate one of them.
 *
 *   XAUUSD   price_scale 100      4394.12  ->  439412
 *   EURUSD   price_scale 100000   1.16752  ->  116752
 *
 * `PHASE2_PLAN_CARD_SPEC.md` §3: a float here would reintroduce the defect the whole codebase was
 * built to avoid, in a place the `_minor` guard did not look. It looks at `_scaled` now too.
 *
 * In `shared/` rather than `server/domain/` for D-022's reason, which is the same one that moved the
 * money parser here: the **client** is the side that needs it — the form where a person types
 * `4394.12` and the view that renders it back. Leaving it server-side means the client grows a second
 * copy, and two price parsers is exactly the defect the rule exists to prevent.
 */

/**
 * `100 -> 2`, `100000 -> 5`. How many decimal places a scale can represent.
 *
 * Counted by dividing, not by `Math.log10`: the logarithm of a power of ten is exact in a double only
 * by luck of the implementation, and "it happens to be exact for the values we use" is not a property
 * worth depending on in the one module whose entire job is not depending on floats.
 *
 * A scale that is not a power of ten is refused rather than rounded. There is no sensible number of
 * decimal places for 256, and a seeded instrument row with a typo in it would otherwise silently
 * store every price for that symbol wrong.
 */
export function decimalsFor(priceScale: number): number {
  if (!Number.isInteger(priceScale) || priceScale < 1) {
    throw new Error(`price_scale must be a positive integer, got ${String(priceScale)}`)
  }

  let decimals = 0
  let remaining = priceScale
  while (remaining % 10 === 0) {
    remaining /= 10
    decimals += 1
  }

  if (remaining !== 1) {
    throw new Error(`price_scale must be a power of ten, got ${String(priceScale)}`)
  }
  return decimals
}

/**
 * Digits, optionally a separator, digits. No sign: a price is a position on a chart, and there is no
 * such thing as a negative one — so `-5` is refused here rather than stored as something the CHECK
 * will reject later with a worse message.
 */
const PRICE = /^(\d+)(?:[.,](\d+))?$/

/**
 * Parse what a person typed into an integer at a given scale — the general form.
 *
 * Reads the digits out of the string, exactly as `parseMoneyToMinor` does and for exactly the same
 * reason: `Math.round(Number.parseFloat('4394.125') * 100)` is right almost always and wrong for the
 * values people type by hand, because a decimal fraction is not a binary one. Reading digits cannot
 * drift, because no binary fraction is ever involved.
 *
 * More decimals than the scale can hold is an error, never a rounding. Rounding `4394.125` to
 * `4394.12` would be choosing a value on his behalf, on a field that decides the size of his
 * position — and the message he needs names the limit, not a number he did not type.
 *
 * **Trailing zeros are not more decimals** (FAST-PLAN-1, D-1212; the owner's rule of 2026-12-17): a platform copies `6942.60`
 * for a symbol quoted to one, and that is 6942.6 exactly — nothing is chosen for him, so it reads. `6942.65` is refused.
 * **After a point only**: `4,100` is as likely four thousand one hundred as 4.10, so a comma with more digits than the scale
 * holds stays refused, as it always was (`data-integrity-reviewer`, 2026-12-18: read, it was a thousand times too small).
 *
 * ## Why `subject` is a parameter
 *
 * A price is not the only decimal a person types into this app. A **volume** is `0.04` lots at a
 * scale of 100, and a **risk percentage** is `1.00%` at a scale of 100 into basis points — the same
 * operation, three times. One implementation is D-022's rule (the money parser exists once because
 * two of them is the defect), and the only thing that genuinely differs between them is the noun in
 * the error message. So the noun is an argument, rather than the parser being copied twice with the
 * word changed — which is how three parsers that disagree at the edges get written.
 */
export function parseDecimalToScaled(
  input: string,
  scale: number,
  subject: string,
  /**
   * How to word "too many decimals" for this quantity.
   *
   * A parameter rather than a second copy of the check: `parsePriceToScaled`'s first cut re-ran the
   * regex and re-counted the fraction itself so that it could say *"this instrument is quoted to 2
   * decimal places"*, which left the same limit tested in two places — flagged by
   * `data-integrity-reviewer` as a drift waiting to happen. The check lives here once; only the
   * sentence varies.
   */
  tooPrecise: (decimals: number, value: string) => string = (decimals, value) =>
    `a ${subject} here has ${String(decimals)} decimal places: ${value}`,
): number {
  const read = readDecimal(input, scale)
  if (read.ok) return read.scaled

  if (read.problem === 'notNumber') throw new Error(`not a ${subject}: ${input}`)
  if (read.problem === 'tooPrecise') throw new Error(tooPrecise(read.decimals, input))
  throw new Error(`${subject} is too large to hold exactly: ${input}`)
}

/** The three ways a typed decimal fails to be a value at a scale (12b-2, D-164). */
export type DecimalProblemKind = 'notNumber' | 'tooPrecise' | 'tooLarge'

export interface DecimalProblem {
  readonly problem: DecimalProblemKind
  /** The decimal places the scale holds — what a "too precise" refusal has to name. */
  readonly decimals: number
}

/**
 * **What is wrong with a typed decimal, as a fact rather than a sentence** — or `null` when it reads.
 *
 * `parseDecimalToScaled` asks exactly this and words its own English; the client asks it to word the same
 * refusal in Farsi, so no language has to be read back out of another's message (D-164). Empty is
 * `notNumber`, as the parser has always thrown for it: whether an empty *box* refuses is its caller's call.
 *
 * **A scale that is not a power of ten throws**, from `decimalsFor`, exactly as the parser does — it is a
 * broken instrument row, not something a person typed, and the server refuses such a row before it is ever
 * sent (`PriceScaleSchema`). `data-integrity-reviewer`, 12b-2: said here because "or `null`" read as total.
 */
export function decimalProblem(input: string, scale: number): DecimalProblem | null {
  const read = readDecimal(input, scale)
  return read.ok ? null : { problem: read.problem, decimals: read.decimals }
}

type DecimalRead = { readonly ok: true; readonly scaled: number } | ({ readonly ok: false } & DecimalProblem)

/** The one place a typed decimal is checked — the regex, the scale's decimals, and the exact-integer ceiling. */
function readDecimal(input: string, scale: number): DecimalRead {
  const decimals = decimalsFor(scale)
  const match = PRICE.exec(input.trim())
  if (match === null) return { ok: false, problem: 'notNumber', decimals }

  const [, whole = '0', fraction = ''] = match
  // Beyond the scale only zeros may stand (D-1212) — they carry no value — and after a comma not even they: `4,100` may be thousands.
  const beyond = fraction.slice(decimals)
  if (beyond !== '' && (/[1-9]/.test(beyond) || !input.includes('.'))) return { ok: false, problem: 'tooPrecise', decimals }

  const scaled = Number(whole) * scale + Number(fraction.slice(0, decimals).padEnd(decimals, '0') || '0')

  // Not a theoretical limit: the calculator multiplies a scaled price by a volume and a per-unit
  // value, and a value that is already near the ceiling makes that product silently lossy.
  if (!Number.isSafeInteger(scaled)) return { ok: false, problem: 'tooLarge', decimals }
  return { ok: true, scaled }
}

/**
 * A price, scaled by its instrument. The named case of `parseDecimalToScaled`, and the one whose
 * message has to be exactly right: *"gold is quoted to 2 decimals"* is what he needs to read when
 * `4394.125` is refused, not a number he did not type.
 */
export function parsePriceToScaled(input: string, priceScale: number): number {
  return parseDecimalToScaled(
    input,
    priceScale,
    'price',
    (decimals, value) => `this instrument is quoted to ${String(decimals)} decimal places: ${value}`,
  )
}

/**
 * A scaled integer back to the digits it came from — `439412` at scale 100 is `'4394.12'`.
 *
 * **One formatter, and no thousands grouping**, which is a deliberate departure from money's two.
 * `shared/money.ts` needs both because `formatMinor` groups for reading (`10,000.00`) and
 * `parseMoneyToMinor` then refuses its own output — the trap D-037 was written about, where a saved
 * account would not save a second time. Here the problem is avoided rather than managed: with no
 * grouping there is one function, it round-trips through the parser by construction, and there is no
 * second one to pick wrongly. A price is read against a chart axis, where grouping is not the
 * convention anyway.
 *
 * The arithmetic is integer division and remainder on an integer, so nothing here is a float.
 */
export function formatScaled(scaled: number, priceScale: number): string {
  if (!Number.isInteger(scaled)) {
    throw new Error(`a price must be an integer number of scaled units, got ${String(scaled)}`)
  }

  const decimals = decimalsFor(priceScale)
  const sign = scaled < 0 ? '-' : ''
  const absolute = Math.abs(scaled)
  const whole = String(Math.trunc(absolute / priceScale))

  if (decimals === 0) return `${sign}${whole}`
  return `${sign}${whole}.${String(absolute % priceScale).padStart(decimals, '0')}`
}
