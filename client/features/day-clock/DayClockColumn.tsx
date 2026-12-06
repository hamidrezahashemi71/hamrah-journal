import { useEffect, type ReactNode } from 'react'

import { useSecondNow } from '../../app/clock/useSecondNow.ts'
import { isPlayedClock, playedOffset } from '../../app/clockKind.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Resource } from '../../app/useResource.ts'
import type { ClockNoticeAnswer } from '../clock-notice/index.ts'
import { browserZoneName, LOCAL_CLOCK_WORDS, useLocalClock } from '../local-clock/index.ts'
import { DayClock } from './DayClock.tsx'
import { readingOf } from './reading.ts'

/** While the offset is not today's, the clock asks the journal again this often — and on returning to the tab. */
const REREAD_MS = 60_000

/**
 * **The start column's contents, in order** (CLOCK-1 C3a, D-1168; ruled 2026-11-25 14:37 and 2026-11-30 14:25): the day's
 * clock at the top, then «آخرین خواندن از متاتریدر» directly under it, handed in (`lastRead` — GUARD-BOX-1's box with its
 * own condition, today only, unwidened). ONE tick and ONE reading here: whatever stands under the clock and tells time
 * reads this very reading, never a second offset or a timer of its own.
 *
 * `now` and the played offset are read in the same tick (§2.5), so a `follow` of the simulator between them cannot mix two
 * clocks. Mounted only while the start column is drawn: no tick, no re-read when it is not.
 */
export function DayClockColumn({ accountId, notice, lastRead }: {
  accountId: string
  /** The clock-notice read the day view already makes (`useMonthData`) — its answer carries the broker's clock now. */
  notice: Resource<ClockNoticeAnswer>
  lastRead: ReactNode
}) {
  const nowMs = useSecondNow()
  const local = useWords(LOCAL_CLOCK_WORDS)
  const [localClock] = useLocalClock()
  const played = isPlayedClock() ? { offsetMinutes: playedOffset() } : null
  const reading = readingOf(
    accountId,
    { clock: notice.data?.clock, failed: notice.error !== null },
    { nowMs, localOffsetMinutes: -new Date(nowMs).getTimezoneOffset() },
    played,
  )
  useRereadWhileStale(reading.shows === 'broker' && reading.staleDay !== null, notice.reload)
  return (
    <>
      {reading.shows !== 'nothing' && <DayClock reading={reading} zone={local.zone[browserZoneName()]} localLine={localClock} />}
      {lastRead}
    </>
  )
}

/**
 * **The journal asked again while the offset is not today's** (the plan's §1.1, data-integrity-reviewer's MINOR 2): the
 * guard's deals read stores a new offset on the server and tells the page nothing, so while the mark shows, the same
 * journal-only GET is asked once a minute and on returning to the tab — and no longer once the answer is today's.
 */
function useRereadWhileStale(stale: boolean, reread: () => void): void {
  useEffect(() => {
    if (!stale) return undefined
    const timer = window.setInterval(reread, REREAD_MS)
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') reread()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [stale, reread])
}
