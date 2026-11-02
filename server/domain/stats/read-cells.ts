import { parseMoneyToMinor } from '../../../shared/money.ts'

/**
 * **A dataset as the statistics read it — the CSV's own header and cells** (STATS-1A, D-896). The page's report and
 * a parse of the exported files are the same input, so every figure on the page can be reproduced from the export
 * (UI_DESIGN_SYSTEM §9 P6). Pure: this folder reads no file and no table. Each cell is read by its column's name, in
 * the unit the export prints it — refused, never guessed, when it is not that.
 */
export interface Table {
  readonly view: string
  readonly header: readonly string[]
  readonly rows: readonly (readonly (string | null)[])[]
}

/** Why a report was not made — said in a sentence; nothing is shown in its place. */
export class StatsRefused extends Error {}

export type Cell = (name: string) => string | null

/** The rows of one view, each read by column name; a column the view does not emit is refused, never read as empty. */
export function rowsOfView(tables: readonly Table[], view: string): Cell[] {
  const table = tables.find((one) => one.view === view)
  if (table === undefined) throw new StatsRefused(`no ${view} dataset`)
  return table.rows.map((row) => (name) => {
    const index = table.header.indexOf(name)
    if (index < 0) throw new StatsRefused(`${view} has no column ${name}`)
    return row[index] ?? null
  })
}

const HUNDREDTHS = /^(-?)(\d+)\.(\d{2})$/

/** A two-place decimal (R, lots, a percentage, a multiple of ATR) to integer hundredths, digit by digit. */
export function hundredths(text: string | null): number | null {
  if (text === null) return null
  const match = HUNDREDTHS.exec(text)
  if (match === null) throw new StatsRefused(`not a two-place figure: ${text}`)
  const [, sign, whole = '0', fraction = '00'] = match
  const value = Number(whole) * 100 + Number(fraction)
  return sign === '-' && value !== 0 ? -value : value
}

export const money = (text: string | null): number | null => (text === null ? null : parseMoneyToMinor(text))

export const integer = (text: string | null): number | null => {
  if (text === null) return null
  if (!/^-?\d+$/.test(text)) throw new StatsRefused(`not an integer: ${text}`)
  return Number(text)
}

export const tokens = (text: string | null): string[] => (text === null ? [] : text.split(' ').filter((token) => token !== ''))

export const required = (text: string | null, name: string): string => {
  if (text === null) throw new StatsRefused(`${name} is empty`)
  return text
}

export const count = (text: string | null, name: string): number => {
  const value = required(text, name)
  if (!/^\d+$/.test(value)) throw new StatsRefused(`${name} is not a count: ${value}`)
  return Number(value)
}

/** `Y`/`N` to a boolean; an empty cell is not known — null, never read as N. */
export function yesNo(text: string | null, name: string): boolean | null {
  if (text === null) return null
  if (text !== 'Y' && text !== 'N') throw new StatsRefused(`${name} is not Y or N: ${text}`)
  return text === 'Y'
}
