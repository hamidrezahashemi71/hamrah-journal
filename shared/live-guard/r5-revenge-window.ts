import { dealMoneyMinor } from './day-figures.ts'
import { hasFired, positionSubject } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R5 — a new position within N minutes of a losing close** (the "revenge window", level 2).
 *
 * A losing close is a closing deal whose own money — profit, commission, swap and fee — is below zero. The window
 * runs from that deal's stamp to the opening deal's, both the broker's. The close of the *same* position never counts
 * (a position cannot be opened after its own close), and a winning or flat close opens no window. Once per position.
 *
 * The window reaches back across the broker's midnight: a loss closed at 23:55 and a position opened at 00:05 are ten
 * minutes apart, whatever day each is filed under (`closingsBefore`, D-388's gap closed).
 */
export const r5RevengeWindow: GuardRule = {
  id: 'R5',
  judge({ facts, figures, fired }) {
    const minutes = facts.settings.revenge_minutes
    if (minutes === null) return []
    if (figures === null || facts.today === null) return 'unavailable'
    const losses = [...facts.today.closingsBefore, ...figures.closings].filter((deal) => dealMoneyMinor(deal) < 0)

    return figures.openings.flatMap((opening) => {
      const subject = positionSubject(opening.position_id)
      if (hasFired(fired, 'R5', subject, 0)) return []
      const before = losses.filter((loss) => {
        const seconds = opening.broker_time_unix - loss.broker_time_unix
        return loss.position_id !== opening.position_id && seconds >= 0 && seconds <= minutes * 60
      })
      const latest = before.at(-1)
      if (latest === undefined) return []
      return [{
        rule: 'R5' as const, level: 2 as const, subject, step: 0,
        measured: {
          symbol: opening.symbol, seconds_after_loss: opening.broker_time_unix - latest.broker_time_unix,
          loss_minor: dealMoneyMinor(latest), window_minutes: minutes,
        },
      }]
    })
  },
}
