import type { OhlcBar } from '../../sp2l/bars.ts'

/**
 * **A broker day built by hand, for the walk's and the account loop's edges** (SIG-C, D-886) — test support only.
 *
 * Prices at XAUUSD's FeneFX scale of 1000. The morning 01:00–09:29 climbs (UP) or falls (DOWN) one way with tiny bars, so
 * the 09:30 proposal is a trend; flat (RANGE) when asked. From 09:30 the bars are calm — range 1.000, open = close — so no
 * hit is found but where a setup is put. A setup is SIG-A's hand-built shape (`detect.test.ts`): on calm bars of range
 * 1.000 the signal bar has range 1.500 and a 60 % body, the key bar a 10 % gap; its levels are then exact:
 *
 *   E1 = P + 0.650, SL = P − 0.500 − 1.036 (ATR 1.0357… rounded outward), TP = E1 + 4.371 (2R to the nearest tick),
 *   leg 2 at E1 + 2.186 = P + 2.836 — for a LONG; mirrored about P for a SHORT.
 */

export const P = 4_000_000
export const LEVELS = { e1: P + 650, sl: P - 1536, tp: P + 5021, add: P + 2836 } as const
export type Way = 'UP' | 'DOWN' | 'FLAT'

const MINUTE = 60
export const dayAt = (day: string): number => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 1000
export const clock = (day: string, hhmm: string): number => dayAt(day) + Number(hhmm.slice(0, 2)) * 3600 + Number(hhmm.slice(3, 5)) * MINUTE

const calmBar = (time: number, price: number): OhlcBar => ({ time, open: price, high: price + 500, low: price - 500, close: price })

/** The day's morning, 01:00–09:29, ending at P. */
export function morning(day: string, way: Way): OhlcBar[] {
  const from = clock(day, '01:00')
  const count = 510
  const step = way === 'UP' ? 10 : way === 'DOWN' ? -10 : 0
  return Array.from({ length: count }, (_, index): OhlcBar => {
    const open = P - (count - index) * step
    // FLAT swings ±0.4 so its range is wide and its move nil: RANGE, never unknown.
    const swing = way === 'FLAT' ? (index % 2 === 0 ? 400 : -400) : 0
    return { time: from + index * MINUTE, open, high: Math.max(open, open + step) + 2 + Math.max(swing, 0), low: Math.min(open, open + step) - 2 + Math.min(swing, 0), close: open + step }
  })
}

/** Calm bars at `price` from `from` up to (not including) `to`. */
export function calm(from: number, to: number, price: number = P): OhlcBar[] {
  const bars: OhlcBar[] = []
  for (let time = from; time < to; time += MINUTE) bars.push(calmBar(time, price))
  return bars
}

/** The setup's signal and key bars at `time`, after calm bars at P; `short` mirrors them about P. */
export function setup(time: number, short = false): OhlcBar[] {
  const signal: OhlcBar = { time, open: P + 100, high: P + 1500, low: P, close: P + 1000 }
  const key: OhlcBar = { time: time + MINUTE, open: P + 1100, high: P + 1200, low: P + 650, close: P + 1000 }
  return short ? [signal, key].map(mirror) : [signal, key]
}

/** A bar of the path after the key, its range under the calm mean so it is never a signal. */
export function bar(time: number, low: number, high: number, close: number, open: number = close): OhlcBar {
  return { time, open, high, low, close }
}

export type Event = readonly [hhmm: string, result: 'win' | 'loss' | 'open']

/**
 * A day: its morning, calm bars, a setup at each event's minute filled on the bar after the key, and ended as said on
 * the next — a win reaches the target with the add on one bar, a loss its stop — then calm to 16:00.
 */
export function syntheticDay(day: string, way: Way, events: readonly Event[]): OhlcBar[] {
  const at = (hhmm: string): number => clock(day, hhmm)
  const bars: OhlcBar[] = [...morning(day, way)]
  let next = at('09:30')
  for (const [hhmm, result] of events) {
    const time = at(hhmm)
    bars.push(...calm(next, time), ...setup(time), bar(time + 120, LEVELS.e1, P + 900, P + 800))
    if (result === 'win') bars.push(bar(time + 180, P + 900, LEVELS.tp, LEVELS.tp))
    if (result === 'loss') bars.push(bar(time + 180, LEVELS.sl, P + 700, LEVELS.sl + 100))
    next = time + (result === 'open' ? 180 : 240)
  }
  bars.push(...calm(next, at('16:00')))
  return bars
}

/** An open trade closed later, by a bar reaching the target at `hhmm`. */
export function closeAt(bars: readonly OhlcBar[], day: string, hhmm: string): OhlcBar[] {
  const time = clock(day, hhmm)
  return bars.map((one) => one.time === time ? bar(time, P + 900, LEVELS.tp, LEVELS.tp) : one)
}

/** The SHORT image of a LONG bar about P. */
export function mirror(one: OhlcBar): OhlcBar {
  return { time: one.time, open: 2 * P - one.open, high: 2 * P - one.low, low: 2 * P - one.high, close: 2 * P - one.close }
}
