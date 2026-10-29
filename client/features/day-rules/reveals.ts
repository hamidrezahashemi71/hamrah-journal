import type { ReadableStorage, WritableStorage } from '../../app/language.ts'

/**
 * **How many times he looked at the hidden balance on a broker day** (G8, D-667) — counted per account and day in
 * this browser. Outcome focus has to be measured to be reduced (§5 G8); a count of one browser is what a browser can
 * honestly say, and it is never frozen into the facts. **Counted, not shown** since UX-6A item 5 (D-812): the day
 * review's «دفعات دیدن موجودی» line left; the count stays for STATS-1, read by `readReveals`.
 *
 * Storage that throws — a private window, blocked site data — reads as no count and writes as nothing.
 */
export const REVEALS_STORAGE_KEY = 'hamrah.balanceReveals'

/** The most days kept: about two months of trading days, so the record never grows without end. */
const KEEP = 60

const keyOf = (accountId: string, day: string): string => `${accountId}:${day}`

function readAll(storage: () => ReadableStorage): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(storage().getItem(REVEALS_STORAGE_KEY) ?? '{}')
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const counts: Record<string, number> = {}
    for (const [key, value] of Object.entries(parsed)) if (typeof value === 'number' && Number.isInteger(value) && value > 0) counts[key] = value
    return counts
  } catch {
    return {}
  }
}

/** The day's count, or null when this browser never revealed it that day. */
export function readReveals(storage: () => ReadableStorage, accountId: string, day: string): number | null {
  return readAll(storage)[keyOf(accountId, day)] ?? null
}

/** One more look. The oldest days fall off past `KEEP`; false when the browser refused it. */
export function countReveal(storage: () => ReadableStorage & WritableStorage, accountId: string, day: string): boolean {
  const all = readAll(storage)
  const key = keyOf(accountId, day)
  const next = { ...all, [key]: (all[key] ?? 0) + 1 }
  // The day is after the account's id: the oldest days are dropped first, whichever account they were of.
  const dayOf = (stored: string): string => stored.slice(stored.lastIndexOf(':') + 1)
  const kept = Object.entries(next).sort(([a], [b]) => dayOf(a).localeCompare(dayOf(b))).slice(-KEEP)
  try {
    storage().setItem(REVEALS_STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)))
    return true
  } catch {
    return false
  }
}
