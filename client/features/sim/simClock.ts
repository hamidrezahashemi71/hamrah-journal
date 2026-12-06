import { useEffect, useState, useSyncExternalStore } from 'react'

import { clockAt, SIM_CLOCK_API, SimClockSchema, type SimClock, type SimClockOp } from '../../../shared/sim/clock.ts'
import { SIM_TRADE_API, SimTradeAnswerSchema, type SimTrade, type SimTradeAnswer } from '../../../shared/sim/trade.ts'
import { markPlayedClock } from '../../app/clockKind.ts'

/**
 * **What the page knows of the simulator: only what its clock says** (SIM-1, D-735). The SIM journal's page loads
 * `browser-clock.js` before the app; that script puts `window.__hamrahSim` here and announces each clock it reads as a
 * `hamrah-sim-clock` event. His journal's page has neither, so `simClock()` is null there and nothing below renders.
 */
interface SimWindow {
  readonly __hamrahSim?: { readonly instance: 'SIM'; readonly clock: SimClock | null; readonly follow: (clock: SimClock) => void }
}

const simOf = (): SimWindow['__hamrahSim'] => (window as unknown as SimWindow).__hamrahSim

/** True on the simulator's page; false on his journal's. Fixed for the page's life. */
export const isSim = (): boolean => simOf() !== undefined

// The page's `Date` is the played clock here (D-735): core's slot says so to whatever measures an age (D-1143), and
// lends the day's clock the played day's broker offset, read as it is asked (CLOCK-1, D-1168).
if (typeof window !== 'undefined' && isSim()) markPlayedClock(() => simClock()?.broker_offset_minutes ?? null)

export function simClock(): SimClock | null {
  return simOf()?.clock ?? null
}

/** Each clock the page's clock reads, announced — for a store that keeps only what it needs of it (`dateVeil.ts`). */
export const subscribeSimClock = (changed: () => void): (() => void) => {
  window.addEventListener('hamrah-sim-clock', changed)
  return () => { window.removeEventListener('hamrah-sim-clock', changed) }
}

/** The clock the page is on, re-read whenever the page's clock reads a new one. */
export function useSimClock(): SimClock | null {
  return useSyncExternalStore(subscribeSimClock, simClock)
}

/** One control (SIM-K3), through this journal to the replay; the page's clock follows the answer at once. False: refused. */
export async function controlSim(op: SimClockOp): Promise<boolean> {
  const response = await fetch(SIM_CLOCK_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(op) })
  if (!response.ok) return false
  const clock = SimClockSchema.parse(await response.json())
  simOf()?.follow(clock)
  return true
}

/** The real wall clock: on the simulator's page `Date` is the played one (D-735), and the anchor is in real time. */
const realNowMs = (): number => Math.round(performance.timeOrigin + performance.now())
const TICK_MS = 250

/**
 * **T, re-computed on the page four times a second while it plays** (owner's first run F5, D-743): the minute turns
 * when the anchor says it does, not when the next one-second read of the clock arrives. Paused, it is the anchor's T.
 */
export function usePlayedT(clock: SimClock): number {
  const [wallMs, setWallMs] = useState(realNowMs)
  const { playing } = clock.anchor
  useEffect(() => {
    if (!playing) return undefined
    const timer = window.setInterval(() => { setWallMs(realNowMs()) }, TICK_MS)
    return () => { window.clearInterval(timer) }
  }, [playing])
  return Math.max(clock.t, clockAt(clock.anchor, playing ? Math.max(wallMs, realNowMs()) : wallMs))
}

/** The manual trade (SIM-2b, D-748), through this journal to the replay: its answer, or null when the replay is not there. */
export async function tradeSim(trade: SimTrade): Promise<SimTradeAnswer | null> {
  const response = await fetch(SIM_TRADE_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(trade) })
  if (response.status === 502) return null
  const answer = SimTradeAnswerSchema.safeParse(await response.json())
  return answer.success ? answer.data : { ok: false, error: `HTTP ${String(response.status)}` }
}
