/**
 * **How far through the played day the clock is** (SIM-3 item 4): the session runs 01:00 → 23:59 on the broker's clock
 * (SIM-K3 pauses at 01:00; the replay's day ends with its last minute). T is broker-clock seconds (SIM-K1), so its
 * minute of the day is read with no offset. Pure, so the bar's one figure is tested without a page.
 */
const DAY_S = 86_400
export const SESSION_OPENS_MIN = 60
export const SESSION_ENDS_MIN = 23 * 60 + 59

const minuteOfDay = (t: number): number => Math.floor((((t % DAY_S) + DAY_S) % DAY_S) / 60)

/** Thousandths of the session gone, 0 before 01:00 and 1000 at 23:59 — integers, so the bar never jitters on a float. */
export function sessionProgress(t: number): number {
  const into = minuteOfDay(t) - SESSION_OPENS_MIN
  const span = SESSION_ENDS_MIN - SESSION_OPENS_MIN
  return Math.min(1000, Math.max(0, Math.round((into * 1000) / span)))
}

/** The played day's session is over: the clock stands on 23:59 — the moment the result is shown. */
export const sessionOver = (t: number): boolean => minuteOfDay(t) >= SESSION_ENDS_MIN
