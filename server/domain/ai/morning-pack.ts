import type { ZoneSource } from '../../../shared/ai/morning.ts'
import { brokerDayStart, DAY_SECONDS } from '../../../shared/broker-day.ts'
import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { formatScaled } from '../../../shared/price.ts'
import { prepPackLines, type PrepPackLevel } from './morning-prep.ts'

/**
 * **The morning card's bar pack: D1 and H1, closed bars only** (AI-1B, D-805, D-806). Pure — `now` arrives as a
 * broker time, the bars as the connector's M1 (D-474: `time`, `high`, `low`; never the open, never a spread).
 *
 * The connector reads one timeframe, M1, and no connector change is in scope, so **D1 and H1 are built here** from the
 * minutes: an H1 bar labelled `T` is the highest high and lowest low of the minutes in `[T, T + 3600)`, a D1 bar the
 * same over the broker day (5L-A's midnight, `brokerDayStart`).
 *
 * **R4 (research/RESEARCH_RULES.md): a bar labelled `T` on timeframe `N` is used only from `T + N`.** The H1 forming
 * now and today's D1 are never in the pack — today's hours appear only as closed H1 bars. Every price in the pack is a
 * bar's high or low as MetaTrader built it; the candidates below are chosen from them, never computed between them,
 * so `prices` is exactly what Claude may quote.
 */
export const D1_BARS = 30
export const H1_BARS = 48
export const HOUR_SECONDS = 3600
/** A tested level's touches lie within this fraction of the mean D1 range — a ratio, never a price constant (R3). */
export const TESTED_SHARE_OF_ADR = 10
const ADR_DAYS = 14

export interface M1Bar {
  readonly time: number
  readonly high_scaled: number
  readonly low_scaled: number
}

export interface Bar {
  /** The bar's label: its first second, broker clock. */
  readonly start: number
  readonly high: number
  readonly low: number
}

export interface Candidate {
  readonly source: ZoneSource
  /** The touches of a tested level; null for the other sources. */
  readonly n: number | null
  readonly level: number
  readonly low: number
  readonly high: number
}

export interface MorningPack {
  readonly symbol: string
  readonly priceScale: number
  readonly nowBroker: number
  readonly d1: readonly Bar[]
  readonly h1: readonly Bar[]
  readonly candidates: readonly Candidate[]
  /** Every price the pack prints, scaled — what the card's figures are checked against. */
  readonly prices: ReadonlySet<number>
  /** ATR(14, M5) of the same read (PLAN-3) — no price, so not in `prices`; the morning card does not print it. */
  readonly atrScaled: number | null
  /** The day's prep levels, when the indicator wrote them (PREP-1, `morning-prep.ts`) — printed, and in `prices`. */
  readonly prep?: readonly PrepPackLevel[]
}

/** The bars of width `size` that have CLOSED by `nowBroker`, oldest first. A forming bar is never returned (R4). */
export function closedBars(m1: readonly M1Bar[], size: number, nowBroker: number): Bar[] {
  const byStart = new Map<number, { high: number; low: number }>()
  for (const minute of m1) {
    const start = minute.time - (((minute.time % size) + size) % size)
    if (start + size > nowBroker) continue
    const was = byStart.get(start)
    byStart.set(start, was === undefined
      ? { high: minute.high_scaled, low: minute.low_scaled }
      : { high: Math.max(was.high, minute.high_scaled), low: Math.min(was.low, minute.low_scaled) })
  }
  return [...byStart.entries()].sort(([a], [b]) => a - b).map(([start, range]) => ({ start, ...range }))
}

/** M5, in seconds, and the bars ATR is the mean of (PLAN-3, D-836). */
export const M5_SECONDS = 300
export const ATR_BARS = 14

/**
 * **ATR(14, M5): the mean high − low of the last 14 CLOSED M5 bars** (PLAN-3, D-836), integer, floored — the scale a
 * built plan's stop buffer and «ورود دور از سطح پلن» are multiples of (R3). The wire carries no close (D-474), so a
 * bar's true range is its high − low: the gap from the previous close is not in it, which on a continuous M5 feed is
 * the smaller part. Built from the M1 read here, as H1 and D1 are; a forming bar is never in it (R4). Null with fewer
 * than 14 closed bars, or a flat run that measures nothing.
 */
export function atrM5(m1: readonly M1Bar[], nowBroker: number): number | null {
  const bars = closedBars(m1, M5_SECONDS, nowBroker).slice(-ATR_BARS)
  if (bars.length < ATR_BARS) return null
  const mean = Math.floor(bars.reduce((sum, bar) => sum + (bar.high - bar.low), 0) / ATR_BARS)
  return mean > 0 ? mean : null
}

/** The mean range of the last 14 closed D1 bars, integer — the scale a tested level's tolerance is a share of (R3). */
export function meanDayRange(d1: readonly Bar[]): number | null {
  const days = d1.slice(-ADR_DAYS)
  if (days.length === 0) return null
  return Math.floor(days.reduce((sum, day) => sum + (day.high - day.low), 0) / days.length)
}

/** The hour inside `bars` that made `price` on `side`, latest first — the band a level is shown with. */
function hourOf(bars: readonly Bar[], side: 'high' | 'low', price: number): Bar | undefined {
  return [...bars].reverse().find((bar) => bar[side] === price)
}

function extreme(bars: readonly Bar[], side: 'high' | 'low'): number | null {
  if (bars.length === 0) return null
  return side === 'high' ? Math.max(...bars.map((bar) => bar.high)) : Math.min(...bars.map((bar) => bar.low))
}

function levelOf(source: ZoneSource, bars: readonly Bar[], side: 'high' | 'low'): Candidate | null {
  const level = extreme(bars, side)
  const hour = level === null ? undefined : hourOf(bars, side, level)
  return level === null || hour === undefined ? null : { source, n: null, level, low: hour.low, high: hour.high }
}

/**
 * The one level the H1 bars touched most on `side`, at least twice: the touches within `tolerance` of each other, the
 * latest touch as the level, the touches' lowest and highest as the band. Ties go to the latest. At most one per side
 * (scope-warden's cut).
 */
export function testedLevel(h1: readonly Bar[], side: 'high' | 'low', tolerance: number): { readonly n: number; readonly level: number; readonly low: number; readonly high: number } | null {
  let best: { n: number; level: number; low: number; high: number; at: number } | null = null
  for (const [index, bar] of h1.entries()) {
    const touches = h1.filter((other) => Math.abs(other[side] - bar[side]) <= tolerance).map((other) => other[side])
    if (touches.length < 2) continue
    if (best === null || touches.length > best.n || (touches.length === best.n && index > best.at)) {
      best = { n: touches.length, level: bar[side], low: Math.min(...touches), high: Math.max(...touches), at: index }
    }
  }
  return best === null ? null : { n: best.n, level: best.level, low: best.low, high: best.high }
}

export function buildMorningPack(input: { readonly symbol: string; readonly priceScale: number; readonly m1: readonly M1Bar[]; readonly nowBroker: number }): MorningPack {
  const allHours = closedBars(input.m1, HOUR_SECONDS, input.nowBroker)
  const d1 = closedBars(input.m1, DAY_SECONDS, input.nowBroker).slice(-D1_BARS)
  const h1 = allHours.slice(-H1_BARS)
  const today = allHours.filter((bar) => bar.start >= brokerDayStart(input.nowBroker))
  const yesterday = d1.at(-1)
  const yesterdayHours = yesterday === undefined ? [] : allHours.filter((bar) => bar.start >= yesterday.start && bar.start < yesterday.start + DAY_SECONDS)
  const adr = meanDayRange(d1)
  const tolerance = adr === null ? null : Math.max(1, Math.floor(adr / TESTED_SHARE_OF_ADR))
  const tested = (side: 'high' | 'low', source: ZoneSource): Candidate | null => {
    const found = tolerance === null ? null : testedLevel(h1, side, tolerance)
    return found === null ? null : { source, ...found }
  }
  const candidates = [
    levelOf('PREV_DAY_HIGH', yesterdayHours, 'high'),
    levelOf('PREV_DAY_LOW', yesterdayHours, 'low'),
    levelOf('SESSION_HIGH', today, 'high'),
    levelOf('SESSION_LOW', today, 'low'),
    tested('high', 'TESTED_HIGH'),
    tested('low', 'TESTED_LOW'),
  ].filter((candidate): candidate is Candidate => candidate !== null)

  const prices = new Set<number>()
  for (const bar of [...d1, ...h1]) prices.add(bar.high).add(bar.low)
  for (const candidate of candidates) prices.add(candidate.level).add(candidate.low).add(candidate.high)
  return { symbol: input.symbol, priceScale: input.priceScale, nowBroker: input.nowBroker, d1, h1, candidates, prices, atrScaled: atrM5(input.m1, input.nowBroker) }
}

/** The pack as Claude reads it: plain lines, prices at the instrument's scale, the broker's clock named as such. */
export function morningPackText(pack: MorningPack): string {
  const price = (scaled: number): string => formatScaled(scaled, pack.priceScale)
  const stamp = (unix: number): string => brokerStampIso(unix).slice(0, 16).replace('T', ' ')
  const line = (label: string, bar: Bar): string => `${label} H ${price(bar.high)} L ${price(bar.low)}`
  return [
    `# Morning bar pack — ${pack.symbol}`,
    `Broker time now: ${stamp(pack.nowBroker)}. Only CLOSED bars are listed; the hour forming now and today's D1 are not.`,
    'Prices are bid bars as MetaTrader built them: highs and lows only.',
    '',
    `## D1, last ${String(pack.d1.length)} closed broker days, oldest first`,
    ...pack.d1.map((bar) => line(stamp(bar.start).slice(0, 10), bar)),
    '',
    `## H1, last ${String(pack.h1.length)} closed hours, oldest first (label = the hour's first minute)`,
    ...pack.h1.map((bar) => line(stamp(bar.start), bar)),
    '',
    '## Candidate zones (source · level · band low–high)',
    ...(pack.candidates.length === 0 ? ['none'] : pack.candidates.map((zone) =>
      `${zone.source}${zone.n === null ? '' : ` x${String(zone.n)}`} · ${price(zone.level)} · ${price(zone.low)}–${price(zone.high)}`)),
    ...prepPackLines(pack),
  ].join('\n')
}
