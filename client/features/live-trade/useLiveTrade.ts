import { useEffect, useReducer, useState } from 'react'

import { readQuote } from '../calculator/quoteApi.ts'
import { readPosition } from './liveApi.ts'
import { applyReading, nextPoll, NO_READING, POLL_OFF, type IntervalMs, type Poll, type PollEvent, type Reading } from './livePoll.ts'
import { readQuoteInterval } from './quoteInterval.ts'

/**
 * **One card's poller** (FIELD-1B item 1, D-578) — at most one per card, because it lives in the card's own view: a
 * folded card's body is unmounted (`CardShell`), as is a deleted card and every card of the day left behind, and the
 * timer goes with it. Everything that decides is `livePoll.ts`; this owns the timer and the two reads.
 *
 * Each tick reads the quote and the position side by side, and **never overlaps the one before** — a slow connector
 * makes ticks late, never concurrent. Both are GETs that reach MetaTrader through the journal; nothing is written.
 */
export interface LiveTradeState {
  readonly poll: Poll
  readonly reading: Reading
  readonly intervalMs: IntervalMs
  /** Now, to the second, for the age on screen and the stale mark. */
  readonly nowMs: number
  readonly press: () => void
}

export function useLiveTrade(accountId: string, symbol: string, ticket: string): LiveTradeState {
  const [poll, dispatch] = useReducer((state: Poll, event: PollEvent) => nextPoll(state, event), POLL_OFF)
  const [reading, setReading] = useState<Reading>(NO_READING)
  const [nowMs, setNow] = useState(() => Date.now())
  // Read when he presses, so a change in Settings applies from the next press.
  const [intervalMs, setIntervalMs] = useState<IntervalMs>(() => readQuoteInterval())
  const on = poll.state === 'on'

  useEffect(() => {
    if (!on) return
    const controller = new AbortController()
    let inFlight = false
    const tick = async (): Promise<void> => {
      if (inFlight) return
      inFlight = true
      const [quote, position] = await Promise.all([
        readQuote(accountId, symbol, controller.signal).catch(() => null),
        readPosition(accountId, ticket, controller.signal).catch(() => null),
      ])
      inFlight = false
      if (controller.signal.aborted) return
      const at = Date.now()
      setReading((before) => applyReading(before, quote, position, at))
      setNow(at)
      if (position?.state === 'closed') dispatch('closed')
    }
    void tick()
    const timer = window.setInterval(() => { void tick() }, intervalMs)
    const clock = window.setInterval(() => { setNow(Date.now()) }, 1000)
    const hidden = (): void => { if (document.visibilityState === 'hidden') dispatch('hidden') }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      window.clearInterval(clock)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [on, accountId, symbol, ticket, intervalMs])

  return {
    poll, reading, intervalMs, nowMs,
    press: () => {
      if (!on) {
        setReading(NO_READING)
        setIntervalMs(readQuoteInterval())
      }
      dispatch('press')
    },
  }
}
