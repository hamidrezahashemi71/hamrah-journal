import { formatMinorForInput } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'

/** A derived row: column name to its cell, null being an empty cell — never a zero standing in for "not known". */
export type Cells = Readonly<Record<string, string | null>>

const HUNDREDTHS = 100

/** Integer minor units to a decimal string, by integer division and remainder (`shared/money.ts`). */
export const moneyCell = (minor: number | null): string | null => (minor === null ? null : formatMinorForInput(minor))

/** An integer in hundredths — R, or a percentage held in hundredths — to a two-place decimal string. */
export const hundredthsCell = (value: number | null): string | null => (value === null ? null : formatScaled(value, HUNDREDTHS))

export const countCell = (value: number | null): string | null => (value === null ? null : String(value))

/** `trades.csv`'s renderers write an absent figure as ''; here an absent figure is null, so the two cannot be told apart. */
export const blankToNull = (text: string): string | null => (text === '' ? null : text)
