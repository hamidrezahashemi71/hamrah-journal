import type { SizingStatus } from '../../../shared/live-guard/sizing-status.ts'
import { formatScaled } from '../../../shared/price.ts'
import { ticketNumber } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { SIZING_WORDS } from './locale/index.ts'
import styles from './SizingPanel.module.css'

/**
 * While the profit lock holds: the stop, per open position, that would secure the lock's level (Addendum §6). Moved out
 * of `SizingPanel.tsx` whole, unchanged, when PROP-2's cap line brought that file to the line rule.
 */
export function LockStops({ stops }: { stops: SizingStatus['lock_stops'] }) {
  const words = useWords(SIZING_WORDS)
  if (stops === null) return <p className={styles.note} data-sizing-lock-stops="unknown">{words.securingUnknown}</p>
  if (stops.length === 0) return null
  return (
    <div data-sizing-lock-stops>
      <p className={styles.note}>{words.securing}</p>
      <ul className={styles.stops}>
        {stops.map((stop) => (
          <li key={stop.ticket} data-sizing-lock-stop={stop.ticket}>{words.securingStop(stop.symbol, ticketNumber(stop.ticket), formatScaled(stop.stop_scaled, stop.price_scale))}</li>
        ))}
      </ul>
    </div>
  )
}
