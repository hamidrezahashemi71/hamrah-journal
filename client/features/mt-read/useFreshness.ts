import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { isPlayedClock } from '../../app/clockKind.ts'
import { freshnessOf, nextStepMs, type ReadState } from './freshness.ts'
import { answered, drifted, forgotten, NO_MEMORY, sinceAdvance, type ReadMemory } from './memory.ts'

/** The page's two clocks, read at one moment: the monotonic one and `Date`. */
interface Clocks {
  readonly perf: number
  readonly wall: number
}
const readClocks = (): Clocks => ({ perf: performance.now(), wall: Date.now() })

/** The age steps once a second — and at the bound's crossing, if that comes first (`nextStepMs`). */
const STEP_MS = 1_000

/** The events a page wakes by: a tab shown or hidden, a page back from the cache, a frozen page resumed. */
const WAKES: readonly { readonly target: 'document' | 'window'; readonly type: string }[] = [
  { target: 'document', type: 'visibilitychange' },
  { target: 'document', type: 'resume' },
  { target: 'window', type: 'pageshow' },
]

/**
 * **The page's memory of the guard's last read, and its one timer** (GUARD-BOX-1 C5; D-1143) — held once per day panel by
 * `MtReadScope`, so there is ONE freshness timer for the page whatever draws the read.
 *
 * - A watching answer for this account is taken before paint (`answered`): a new read is never drawn for a frame with the
 *   old one's age.
 * - The timer runs only while a read of this account is on screen: once a second it steps the age — and at the very
 *   millisecond an age crosses the bound, if that comes sooner (`nextStepMs`) — and on the journal's clock it forgets when
 *   `Date.now()` moved more than 2 s apart from `performance.now()` (a laptop that slept, a clock set). One timeout pending
 *   at a time, re-planned at each step and at each new read.
 * - `visibilitychange`, `pageshow` and `resume` forget too. Until the next answer the read is not fresh, whatever the
 *   clocks say — and when it comes, on the journal the read's own instant judges it.
 * - A page read that fails changes nothing: the status in hand is the same, so its age keeps growing.
 *
 * It hands out its own monotonic `now` beside the read — «خواندن دوباره»'s 20 s are measured on it (D-1148): no second timer.
 */
export function useFreshness(accountId: string, status: GuardStatus | null): { readonly read: ReadState; readonly nowPerf: number } {
  const played = isPlayedClock()
  const [memory, setMemory] = useState<ReadMemory>(NO_MEMORY)
  const [clocks, setClocks] = useState<Clocks>(readClocks)
  const mine = status !== null && status.state === 'watching' && status.account_id === accountId ? status : null
  const at = mine?.at ?? null
  // What identifies a read: its own instant on the journal; on a played clock, the answer itself (memory.ts).
  const token: unknown = mine === null ? null : played ? mine : mine.at

  useLayoutEffect(() => {
    if (at === null) return
    const now = readClocks()
    setMemory((was) => answered(was, accountId, token, at, now.perf))
    setClocks(now)
  }, [accountId, token, at])

  const ticking = mine !== null
  const seenAtPerf = memory.seenAtPerf
  // The two clocks' offset at the last step — kept across the timer's restarts, so a sleep between two is still seen.
  const offset = useRef<number | null>(null)
  useEffect(() => {
    if (!ticking) {
      offset.current = null
      return undefined
    }
    const atMs = at === null ? Number.NaN : Date.parse(at)
    // The ages the bound judges now: the page's own, and on the journal's clock the read's (freshness.ts).
    const ages = (now: Clocks): number[] => [now.perf - seenAtPerf, ...(played ? [] : [now.wall - atMs])]
    let timer = 0
    const step = (): void => {
      const now = readClocks()
      const next = now.wall - now.perf
      if (!played && offset.current !== null && drifted(offset.current, next)) setMemory(forgotten)
      offset.current = next
      setClocks(now)
      timer = window.setTimeout(step, nextStepMs(ages(now), STEP_MS))
    }
    const now = readClocks()
    offset.current ??= now.wall - now.perf
    timer = window.setTimeout(step, nextStepMs(ages(now), STEP_MS))
    return () => {
      window.clearTimeout(timer)
    }
  }, [ticking, played, seenAtPerf, at])

  useEffect(() => {
    const forget = (): void => {
      setMemory(forgotten)
      setClocks(readClocks())
    }
    for (const wake of WAKES) (wake.target === 'document' ? document : window).addEventListener(wake.type, forget)
    return () => {
      for (const wake of WAKES) (wake.target === 'document' ? document : window).removeEventListener(wake.type, forget)
    }
  }, [])

  const own = memory.accountId === accountId
  const read = freshnessOf({
    status,
    accountId,
    sinceAdvanceMs: own ? sinceAdvance(memory, clocks.perf) : Number.NaN,
    wallAgeMs: played || at === null ? Number.NaN : clocks.wall - Date.parse(at),
    playedClock: played,
    lastAnswerAt: own ? memory.lastAnswerAt : null,
  })
  return { read, nowPerf: clocks.perf }
}
