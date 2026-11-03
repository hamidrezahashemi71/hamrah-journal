/**
 * **When the mentor's rotation speaks next** (MENTOR-1B, SMB7 item 2; owner's ruling R4, 2026-11-03) — "at random
 * times", made reproducible: each gap is drawn from a hash of the account, the broker day and how many the rotation
 * has said today, so a test replays a day exactly and a restart of the journal does not reshuffle it. Pure.
 *
 * Nothing before his first open of the journal on that broker day; the first 5–30 minutes after it; each next 45–120
 * minutes after the one before. A new broker day starts over at its own first open.
 */
export const FIRST_GAP_MINUTES = { from: 5, to: 30 } as const
export const NEXT_GAP_MINUTES = { from: 45, to: 120 } as const

const MINUTE_MS = 60_000

/** FNV-1a, 32 bits — a spread, not a secret. */
function hash32(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}

/** Whole minutes in [from, to], the same for the same (account, day, n). */
export function gapMinutes(accountId: string, brokerDay: string, n: number): number {
  const range = n === 0 ? FIRST_GAP_MINUTES : NEXT_GAP_MINUTES
  return range.from + (hash32(`${accountId}|${brokerDay}|${String(n)}`) % (range.to - range.from + 1))
}

export interface RotationFacts {
  readonly accountId: string
  readonly brokerDay: string
  /** His first open of the journal on this broker day — null: not yet, so the rotation is silent. */
  readonly firstLookAtMs: number | null
  /** The rotation's tips already shown on this account and day, and the latest one's instant. */
  readonly shownToday: number
  readonly lastShownAtMs: number | null
}

/** The instant the next rotation tip is due — null before the day's first open. */
export function rotationDueAtMs(facts: RotationFacts): number | null {
  if (facts.firstLookAtMs === null) return null
  const from = facts.shownToday === 0 || facts.lastShownAtMs === null ? facts.firstLookAtMs : facts.lastShownAtMs
  return from + gapMinutes(facts.accountId, facts.brokerDay, facts.shownToday) * MINUTE_MS
}
