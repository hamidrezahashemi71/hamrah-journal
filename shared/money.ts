/**
 * Money, at the two edges where it stops being an integer.
 *
 * Between these two functions money is an integer number of minor units and nothing else
 * (CLAUDE.md rule 1). `parseMoneyToMinor` is the only way in, `formatMinor` the only way out,
 * and a guard test scans the source to keep it that way.
 *
 * These live in `shared/` rather than `server/domain/` because the client is the side that
 * needs them — the form where a person types 125.50 and the display that renders it back.
 * See ARCHITECTURE.md D-022.
 */

/** `12`, `12.3`, `12.34`, with an optional leading minus and `,` accepted as the separator. */
const MONEY = /^(-?)(\d+)(?:[.,](\d{1,2}))?$/

/** A third decimal — the near-miss with a reason of its own, in both languages. Zeros too: money has no finer scale to drop. */
export const isFinerThanMoney = (input: string): boolean => /^-?\d+[.,]\d{3,}$/.test(input.trim())

/**
 * Parse what a person typed into integer minor units.
 *
 * Deliberately *not* `Math.round(Number.parseFloat(input) * 100)`. That is right almost always
 * and wrong for exactly the values people type by hand: `1.005 * 100` is `100.49999999999999`,
 * so it rounds down and quietly loses a cent. Reading the digits out of the string cannot
 * drift, because it never involves a binary fraction at all.
 */
export function parseMoneyToMinor(input: string): number {
  const trimmed = input.trim()
  const match = MONEY.exec(trimmed)

  if (match === null) {
    // A third decimal is the common near-miss, and it deserves its own message: rounding it
    // for the user would be picking a cent on their behalf.
    if (isFinerThanMoney(trimmed)) {
      throw new Error(`money has at most two decimal places: ${input}`)
    }
    throw new Error(`not a money value: ${input}`)
  }

  const [, sign, whole = '0', fraction = ''] = match
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  // `-0` would be a landmine for any later Object.is or Math.sign check on a _minor value.
  if (minor === 0) return 0
  return sign === '-' ? -minor : minor
}

/**
 * The single display formatter — the one place `toFixed`-style rounding is allowed.
 *
 * Latin numerals always, whatever the ambient locale: the journal is bilingual and the numbers
 * stay readable in both halves of it (UX rule 5). The currency is rendered by the caller, which
 * knows which account it belongs to.
 *
 * **The thousands are grouped from the digit string, not by `toLocaleString`** (12a). It used to be
 * `whole.toLocaleString('en-US')` — pinned to a locale, so right, but through the one API the digits
 * guard (`shared/no-locale-digits.test.ts`) exists to keep out of this app. Grouping three digits at a
 * time needs no locale at all.
 */
export function formatMinor(minor: number): string {
  if (!Number.isInteger(minor)) {
    throw new Error(`money must be an integer number of minor units, got ${String(minor)}`)
  }

  const negative = minor < 0
  const absolute = Math.abs(minor)
  const whole = Math.trunc(absolute / 100)
  const fraction = absolute % 100

  return `${negative ? '-' : ''}${groupThousands(String(whole))}.${String(fraction).padStart(2, '0')}`
}

/** `'1234567'` → `'1,234,567'`: a comma before every run of three digits that reaches the end. */
function groupThousands(digits: string): string {
  return digits.replaceAll(/\B(?=(?:\d{3})+$)/g, ',')
}

/**
 * Minor units as a plain editable decimal — `12550` becomes `'125.50'`.
 *
 * Distinct from `formatMinor`, which groups thousands for *reading*: `'10,000.00'` cannot be fed
 * back to `parseMoneyToMinor`, so seeding an edit form with it would make a saved-then-reopened
 * account fail to save. This is the input-side counterpart, and a test asserts the round trip.
 *
 * The arithmetic is integer division and remainder on an integer, so nothing here is a float.
 */
export function formatMinorForInput(minor: number): string {
  if (!Number.isInteger(minor)) {
    throw new Error(`money must be an integer number of minor units, got ${String(minor)}`)
  }
  const sign = minor < 0 ? '-' : ''
  const absolute = Math.abs(minor)
  return `${sign}${String(Math.trunc(absolute / 100))}.${String(absolute % 100).padStart(2, '0')}`
}

/** Just enough of a balance-affecting card to say what it did to the balance. */
export interface MoneyColumns {
  readonly id: string
  readonly profit_minor: number | null
  readonly loss_minor: number | null
}

/**
 * **What a balance-affecting card did to the balance** — profit minus loss, in minor units.
 *
 * Both columns are nullable in the row type only because other kinds share the row. On a card that
 * moves the balance they cannot be null: `CardSchema` refuses such a row on every read (D-015), the
 * DDL refuses it on every write (D-018), and the registry guard refuses a kind that could produce one
 * (D-063). So a null here is not "no money" — it is a state three layers say cannot exist.
 *
 * It used to be `profit_minor ?? 0`, in `server/domain/balance.ts` and again in `ResultView`, which
 * turns that impossible state into a card silently worth zero in the one figure the app exists to get
 * right. The absence-as-zero guard (11c′) flagged both. **It throws instead**: a loud failure on a
 * state that should never happen is better than a quiet wrong balance on one that somehow did.
 *
 * In `shared/` because both sides need it — the balance on the server, the amount on the Result row
 * on the client (D-022).
 */
export function netMinor(card: MoneyColumns): number {
  if (card.profit_minor === null || card.loss_minor === null) {
    throw new Error(
      `card ${card.id} moves the balance but carries no profit or loss — the row schema, the DDL ` +
        'and the registry guard should all have refused it',
    )
  }
  return card.profit_minor - card.loss_minor
}
