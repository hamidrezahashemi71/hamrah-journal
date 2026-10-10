import { hasFired } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R16 — a stop was moved away from price** (level 3 — the highest-severity behaviour event, Addendum B §5).
 *
 * The widenings are `stop-widenings.ts`'s, read off the recorder's own lines: the rule **needs the recorder**, and on
 * an account where none runs it is not available — never inferred from two polls of the position (Addendum §12).
 * `step` is the line's second of the broker day, so each widening fires once and a restart fires none again.
 */
export const r16StopWidened: GuardRule = {
  id: 'R16',
  judge({ facts, fired }) {
    if (facts.stops.state === 'none') return 'no-recorder'
    if (facts.stops.state === 'unread') return 'unavailable'
    return facts.stops.widenings.flatMap((widening) => {
      const step = widening.broker_time_unix - facts.dayStartUnix
      if (step < 0 || hasFired(fired, 'R16', widening.ticket, step)) return []
      return [{
        rule: 'R16' as const, level: 3 as const, subject: widening.ticket, step,
        measured: { symbol: widening.symbol, price_scale: widening.price_scale, from_scaled: widening.from_scaled, to_scaled: widening.to_scaled },
      }]
    })
  },
}
