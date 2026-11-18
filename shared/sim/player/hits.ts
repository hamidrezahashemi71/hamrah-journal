import type { ProposalLabel } from '../../schemas/signal.ts'
import { M1_SECONDS, m5FromM1, settledOnly, type OhlcBar } from '../../sp2l/bars.ts'
import { contextDueAt, contextReadWindow, proposalOfBars } from '../../sp2l/context-proposal.ts'
import { detectSp2l, sidesFor, type Sp2lHit } from '../../sp2l/detect.ts'

/**
 * **The hits the mechanical player may take on one broker day, as known at `brokerNow`** (SIM-4; the owner's ruling R2).
 * Pure, and the same code SIG-A's shadow pass runs (`server/signals/pass.ts`) — no second detector:
 *
 * - the day's context is the 09:30 proposal (`proposalOfBars` of the M5 bars of [01:00, 09:30)) standing in for his own
 *   call, which the player has none of — through SIG-A's own `sidesFor`: UP → LONG only, DOWN → SHORT only, RANGE or
 *   UNKNOWN → both;
 * - the hits are `detectSp2l` of the day's bars from 09:00, **each bar used only once a later bar follows it**
 *   (`settledOnly`, R4) and only those closed by `brokerNow` — so a bar after `brokerNow` changes nothing, which is the
 *   look-ahead guard on this side (the replay holds its own, SIM-P3);
 * - in the order they became known (`key_time`), a hit known from the minute after its key bar closed.
 *
 * A hit's figures read only rows before its signal bar, so the same hit is found at any later `brokerNow`: deciding each
 * at its own minute is the same as having watched every minute — what keeps the player deterministic.
 */
const DETECT_FROM_SECONDS = 9 * 3600

export interface DayHits {
  readonly label: ProposalLabel
  readonly hits: readonly Sp2lHit[]
}

/** The minute a hit is known from: its key bar has closed. Its order is set up then. */
export const knownAt = (hit: Sp2lHit): number => hit.key_time + M1_SECONDS

export function dayHits(m1: readonly OhlcBar[], dayStart: number, brokerNow: number): DayHits {
  const closed = m1.filter((bar) => bar.time + M1_SECONDS <= brokerNow)
  const { from, to } = contextReadWindow(dayStart)
  // 09:29's bar is final only once the market printed after it — before then, and on a day with no market, no context.
  const proposal = closed.some((bar) => bar.time > to)
    ? proposalOfBars(m5FromM1(closed.filter((bar) => bar.time >= from && bar.time <= to), contextDueAt(dayStart)))
    : null
  const label: ProposalLabel = proposal === null || proposal.state === 'unknown' ? 'UNKNOWN' : proposal.label
  const sides = sidesFor(label === 'UP' || label === 'DOWN' ? label : null)
  // Read through the minute now forming, its last bar dropped: as SIG-A's pass, a bar counts once a later one is printed.
  const hits = detectSp2l(settledOnly(m1.filter((bar) => bar.time >= dayStart + DETECT_FROM_SECONDS && bar.time <= brokerNow)), brokerNow, sides)
  return { label, hits: [...hits].sort((a, b) => a.key_time - b.key_time || a.signal_time - b.signal_time) }
}
