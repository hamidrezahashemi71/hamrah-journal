import { useEffect, useState } from 'react'

import { effectiveEndMs } from '../../../shared/day-pause/rule.ts'
import type { DayPause } from '../../../shared/schemas/day-pause.ts'
import { DAY_RULES_CHANGED, useDayRules } from '../day-rules/index.ts'
import { tradingDayOf, type TradingDay } from './pauseText.ts'

/**
 * **«مکث» now, for the account on screen** (PAUSE-1, D-1122) — from today's rules read (`pause`: in force at the server's
 * instant, D-1119) and ONE timer to its end: at that minute the pause leaves the page — the row, the doors — with no reload,
 * and the rules are read again. Nothing here decides a pause: the server named it in force when it answered.
 */
export interface PauseNow {
  /** The trading day by the server's clock — null with no measured clock (no pause can start, no press is drawn). */
  readonly day: TradingDay | null
  /** The pause in force, or null — none, or its end reached since the read. */
  readonly pause: DayPause | null
  /** «پایان روز» was pressed today: a pause has nothing left to stop. */
  readonly ended: boolean
}

export function usePauseNow(accountId: string | null): PauseNow | null {
  const rules = useDayRules(accountId)
  const pause = rules?.pause ?? null
  const endMs = pause === null ? null : effectiveEndMs(pause)
  // The id of a pause whose end the timer met — past, whatever the last read said.
  const [over, setOver] = useState<string | null>(null)
  useEffect(() => {
    if (pause === null || endMs === null) return
    const timer = window.setTimeout(() => {
      setOver(pause.id)
      window.dispatchEvent(new Event(DAY_RULES_CHANGED))
    }, Math.max(0, endMs - Date.now()) + 50)
    return () => { window.clearTimeout(timer) }
  }, [pause, endMs])
  if (rules === null) return null
  return { day: tradingDayOf(rules), pause: pause !== null && pause.id !== over ? pause : null, ended: rules.day_end !== null }
}
