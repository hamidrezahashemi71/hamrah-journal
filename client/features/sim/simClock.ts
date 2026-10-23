import { useSyncExternalStore } from 'react'

import { SIM_CLOCK_API, SimClockSchema, type SimClock, type SimClockOp } from '../../../shared/sim/clock.ts'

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

export function simClock(): SimClock | null {
  return simOf()?.clock ?? null
}

const subscribe = (changed: () => void): (() => void) => {
  window.addEventListener('hamrah-sim-clock', changed)
  return () => { window.removeEventListener('hamrah-sim-clock', changed) }
}

/** The clock the page is on, re-read whenever the page's clock reads a new one. */
export function useSimClock(): SimClock | null {
  return useSyncExternalStore(subscribe, simClock)
}

/** One control (SIM-K3), through this journal to the replay; the page's clock follows the answer at once. False: refused. */
export async function controlSim(op: SimClockOp): Promise<boolean> {
  const response = await fetch(SIM_CLOCK_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(op) })
  if (!response.ok) return false
  const clock = SimClockSchema.parse(await response.json())
  simOf()?.follow(clock)
  return true
}
