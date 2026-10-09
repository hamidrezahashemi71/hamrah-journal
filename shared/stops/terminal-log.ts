/**
 * **The terminal's own log, read for one thing: the stops he set on the desktop before the recorder existed**
 * (owner's ruling, 2026-10-08, D-320; built 23C, D-371).
 *
 * Its format is free text, measured on his `logs\20261006.log` rather than assumed:
 * - The file is UTF-16 with tab-separated fields: `<code>\t<level>\t<HH:MM:SS.mmm>\t<source>\t<message>`.
 * - The time is his **local** wall clock. The date is the file's name.
 * - A stop change is written three times:
 *   ```
 *   PI 0 14:02:59.825 Trades '53196379': modify #385779063 buy 0.05 XAUUSD sl: 0.00, tp: 0.00 -> sl: 4152.94, tp: 4158.20
 *   FH 0 14:03:00.021 Trades '53196379': accepted modify #385779063 buy 0.05 XAUUSD sl: 0.00, tp: 0.00 -> sl: 4152.94, tp: 4158.20
 *   RJ 0 14:03:00.022 Trades '53196379': modify #385779063 buy 0.05 XAUUSD -> sl: 4152.94, tp: 4158.20 done in 196.752 ms
 *   ```
 *
 * A request counts only once a later `done` line for the same position confirms the same values, since a refused
 * modify has none. Its time is the **request's**, the moment he set the stop; the `done` line is its proof. Only the
 * request carries the values **before** the change, which is what tells a stop set here from one set elsewhere
 * (`stop-evidence.ts`).
 *
 * A pending order's modify (`modify order #… sell limit … at …`, done as `… -> price: …`) and every other line fail the
 * patterns and are ignored. So is a line of another account.
 */

export interface LogModify {
  readonly position: number
  readonly symbol: string
  readonly before: { readonly sl: string; readonly tp: string }
  readonly after: { readonly sl: string; readonly tp: string }
  /** The request's local wall clock, `HH:MM:SS.mmm`, on the file's date. */
  readonly local_time: string
}

const NUMBER = '([0-9]+(?:\\.[0-9]+)?)'
const HEAD = '^modify #([0-9]+) (?:buy|sell) [0-9.]+ ([A-Za-z0-9._#-]+)'
const REQUEST = new RegExp(`${HEAD} sl: ${NUMBER}, tp: ${NUMBER} -> sl: ${NUMBER}, tp: ${NUMBER}$`)
const DONE = new RegExp(`${HEAD} -> sl: ${NUMBER}, tp: ${NUMBER} done in [0-9.]+ ms$`)
const LINE = /^[A-Z]{2}\t[0-9]+\t([0-2][0-9]:[0-5][0-9]:[0-5][0-9]\.[0-9]{3})\tTrades\t'([0-9]+)': (.*)$/

interface Parsed {
  readonly time: string
  readonly message: string
}

/** The confirmed stop changes of one account, in the order he made them. */
export function logModifies(lines: readonly string[], account: number): LogModify[] {
  const mine = lines.flatMap((line): Parsed[] => {
    const match = LINE.exec(line)
    return match?.[2] === String(account) ? [{ time: match[1] as string, message: match[3] as string }] : []
  })
  return mine.flatMap((line, index) => {
    const request = REQUEST.exec(line.message)
    if (request === null) return []
    const [, position = '', symbol = '', beforeSl = '', beforeTp = '', afterSl = '', afterTp = ''] = request
    // The position's NEXT request-or-done line must be a done with these values. A later done belongs to a later
    // request: a refused modify followed by an identical one is one change, at the second one's time.
    const next = mine.slice(index + 1).find((later) => [REQUEST, DONE].some((pattern) => pattern.exec(later.message)?.[1] === position))
    const done = next === undefined ? null : DONE.exec(next.message)
    if (done === null || done[2] !== symbol || done[3] !== afterSl || done[4] !== afterTp) return []
    if (!Number.isSafeInteger(Number(position))) return []
    return [{
      position: Number(position), symbol,
      before: { sl: beforeSl, tp: beforeTp }, after: { sl: afterSl, tp: afterTp }, local_time: line.time,
    }]
  })
}
