import { brokerDayStart } from '../broker-day.ts'
import { NO_FIGURES, type BreakoutFigures } from '../schemas/breakout.ts'
import type { Direction } from '../schemas/primitives.ts'
import { breakoutSessionAt } from '../sessions/broker-session.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { approachOf } from './approach.ts'
import { atrScaledOf, atrSumOf, barBodyBp, barSizeBp, compressionBp, overlapBp } from './figures.ts'
import { levelOf, roomRHundredths, swingsOf, touchCount, windowOf, type Barrier } from './levels.ts'
import { BREAKOUT_RULES, type BreakoutRules } from './rules.ts'

/**
 * **A breakout snapshot, from what the moment could see** (BRK-1, D-867). Pure — the pass hands it the card as first
 * saved, the rows `rowsAt` kept, the moment on the broker's clock and the calendar's answer.
 *
 * Each figure is NULL exactly when one of its own inputs is missing, and never stands in for another: no rows (the
 * market shut, a connector that read none) leaves every bar figure NULL but still names the session and the news; no
 * direction leaves the signed and directional ones NULL; no stop leaves the room NULL. An unpriced symbol is decided
 * before this is called — the whole snapshot NULL (`NO_FIGURES`).
 */
export interface BreakoutCard {
  readonly direction: Direction | null
  readonly entry_scaled: number | null
  readonly stop_scaled: number | null
}

export interface BreakoutInput {
  readonly card: BreakoutCard
  readonly barrier: Barrier
  /** The M5 rows completed by the moment, oldest first — `rowsAt`; null when there was no window to read. */
  readonly rows: readonly OhlcBar[] | null
  /** The moment, broker clock, whole seconds. */
  readonly asOf: number
  /** `minutesFromNearestRelease`'s answer, or null. */
  readonly newsMinutes: number | null
}

export function breakoutOf({ card, barrier, rows, asOf, newsMinutes }: BreakoutInput, rules: BreakoutRules = BREAKOUT_RULES): BreakoutFigures {
  const timed: BreakoutFigures = { ...NO_FIGURES, brk_session: breakoutSessionAt(Math.floor((asOf - brokerDayStart(asOf)) / 60)), brk_news_minutes: newsMinutes }
  const signal = rows?.at(-1)
  const atrSum = rows === null ? null : atrSumOf(rows, rules)
  const window = rows === null ? null : windowOf(rows, rules)
  const swings = window === null ? null : swingsOf(window, rules)
  const level = levelOf(barrier, card.entry_scaled, swings, atrSum, rules)
  const direction = card.direction
  return {
    ...timed,
    brk_level_scaled: level?.scaled ?? null,
    brk_level_source: level?.source ?? null,
    brk_touch_count: window === null || atrSum === null || level?.scaled == null ? null : touchCount(window, level.scaled, atrSum, rules),
    brk_compression_bp: rows === null || atrSum === null ? null : compressionBp(rows, atrSum, rules),
    brk_overlap_bp: rows === null ? null : overlapBp(rows, rules),
    brk_approach: rows === null || direction === null ? null : approachOf(rows, direction, rules),
    brk_bar_body_bp: signal === undefined || direction === null ? null : barBodyBp(signal, direction),
    brk_bar_size_bp: signal === undefined || atrSum === null ? null : barSizeBp(signal, atrSum, rules),
    brk_room_r_hundredths: swings === null || direction === null || card.entry_scaled === null ? null : roomRHundredths(direction, card.entry_scaled, card.stop_scaled, swings),
    // Under half a tick rounds to 0, which is no price: NULL (`data-integrity-reviewer`, D-875).
    brk_atr_scaled: atrSum === null || atrScaledOf(atrSum, rules) === 0 ? null : atrScaledOf(atrSum, rules),
  }
}
