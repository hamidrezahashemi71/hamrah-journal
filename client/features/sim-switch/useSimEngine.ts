import { createContext, use, useCallback, useEffect, useState } from 'react'

import { SIM_HEARTBEAT_MS, type SimDayChoice, type SimEngineStatus, type SimSettings } from '../../../shared/sim/engine.ts'
import { heartbeatSimEngine, playSimDay, readSimEngine, saveSimSettings, startSimEngine } from './api.ts'

/**
 * **Which journal the window shows, and the simulator's engine behind it** (SIM-3 item 1, D-750).
 *
 * - **The mode lives in memory only**: every load of the window is his journal. The simulator is a place he goes to,
 *   never one the app lands him in.
 * - **Going to «شبیه‌ساز» starts the engine** when it is not already on; going back to «کار» leaves it running, so
 *   coming back is instant and the played day is where he left it.
 * - **The window says it is open** every `SIM_HEARTBEAT_MS` while the engine is on, in either mode (D-751); a closed
 *   window stops saying so, and the server ends the engine. Nothing is sent on unload: a reload must not end a day.
 */
export type WindowMode = 'work' | 'sim'

export interface SimEngineControl {
  readonly mode: WindowMode
  readonly status: SimEngineStatus | null
  /** His own server did not answer (rare: it serves this page). */
  readonly unreachable: boolean
  readonly enter: (mode: WindowMode) => void
  readonly start: () => void
  readonly saveSettings: (settings: SimSettings) => Promise<string | null>
  /** Plays another day — the engine restarts on it (D-754). His sentence when it cannot, else null. */
  readonly playDay: (choice: SimDayChoice) => Promise<string | null>
}

const STARTING_POLL_MS = 1_000
const engineOn = (status: SimEngineStatus | null): boolean => status?.state === 'starting' || status?.state === 'running'

export function useSimEngineState(): SimEngineControl {
  const [mode, setMode] = useState<WindowMode>('work')
  const [status, setStatus] = useState<SimEngineStatus | null>(null)
  const [unreachable, setUnreachable] = useState(false)

  const follow = useCallback((read: Promise<SimEngineStatus>): void => {
    read.then((next) => { setStatus(next); setUnreachable(false) }, () => { setUnreachable(true) })
  }, [])

  const start = useCallback(() => { follow(startSimEngine()) }, [follow])
  const enter = useCallback((next: WindowMode) => {
    setMode(next)
    if (next === 'sim' && !engineOn(status)) start()
  }, [start, status])

  // Starting: asked again each second until the SIM journal answers as ours, or the launcher refused.
  const starting = status?.state === 'starting'
  useEffect(() => {
    if (!starting) return undefined
    const timer = window.setInterval(() => { follow(readSimEngine()) }, STARTING_POLL_MS)
    return () => { window.clearInterval(timer) }
  }, [starting, follow])

  const on = engineOn(status)
  useEffect(() => {
    if (!on) return undefined
    const beat = (): void => { heartbeatSimEngine().catch(() => undefined) } // a missed beat is one of many; the next says it
    const timer = window.setInterval(beat, SIM_HEARTBEAT_MS)
    // A hidden window's timers are slowed (D-751): the moment it is shown again, it says so at once.
    const shown = (): void => { if (document.visibilityState === 'visible') beat() }
    document.addEventListener('visibilitychange', shown)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', shown) }
  }, [on])

  const saveSettings = useCallback(async (settings: SimSettings): Promise<string | null> => {
    try {
      setStatus(await saveSimSettings(settings))
      return null
    } catch (cause: unknown) {
      return cause instanceof Error ? cause.message : String(cause)
    }
  }, [])

  const playDay = useCallback(async (choice: SimDayChoice): Promise<string | null> => {
    try {
      setStatus(await playSimDay(choice))
      return null
    } catch (cause: unknown) {
      return cause instanceof Error ? cause.message : String(cause)
    }
  }, [])

  return { mode, status, unreachable, enter, start, saveSettings, playDay }
}

export const SimEngineContext = createContext<SimEngineControl | null>(null)

/** The window's control; null on a page with no switch (the simulator's own page, inside the frame). */
export function useSimEngine(): SimEngineControl | null {
  return use(SimEngineContext)
}
