import { cell } from '../domain/day-export/csv.ts'
import type { Dataset } from './datasets.ts'

/**
 * **One dataset as CSV** — the header is the registry's names, then one line per row, `\r\n` after every line.
 *
 * UTF-8 with **no** byte-order mark: these files are read by notebooks, FX LAB and Claude, where a BOM becomes part of
 * the first column's name. An empty cell is null — never a zero. Quoting and the formula guard are `trades.csv`'s own
 * `cell`, so a setup he named `=SP2L` is text here too.
 */
export function datasetCsv(dataset: Dataset): string {
  return csvOf(dataset.columns.map((column) => column.name), dataset.rows)
}

/** A header and its rows as CSV, by the same rules — the shadow signals' CSV shares them (SIG-HIST-1, D-1076). */
export function csvOf(header: readonly string[], rows: readonly (readonly (string | null)[])[]): string {
  const lines = [header, ...rows.map((row) => row.map((value) => value ?? ''))]
  return lines.map((cells) => cells.map(cell).join(',')).join('\r\n') + '\r\n'
}
