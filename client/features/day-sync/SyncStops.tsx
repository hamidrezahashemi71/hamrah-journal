import type { ReactNode } from 'react'

import { kindFilledFrom } from '../../../shared/card-kinds/index.ts'
import type { Measurement } from '../../../shared/clock-history.ts'
import type { StopRow } from '../../../shared/day-sync/proposal.ts'
import { formatScaled } from '../../../shared/price.ts'
import { StopSourceSchema } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useKindName } from '../cards/kinds/index.ts'
import { STOP_WORDS } from '../cards/kinds/trade/stops/locale/index.ts'
import { durationText } from '../cards/kinds/trade/stops/stopLines.ts'
import { clockTime } from '../cards/time.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import { ClockAssumedNote } from './SyncRowNotes.tsx'
import styles from './SyncDay.module.css'

/**
 * **The stops for the trades already in the journal** (day 23C-2, D-375): one tick for the group, as the closures have,
 * because each is what MetaTrader saw and each fills only a blank column. One line per card, in the card's own words
 * (`STOP_WORDS`), so the preview and the card read alike. A value he typed is named as kept; a stop on the winning side
 * of the entry is named as not written.
 */
export function SyncStops({ stops, clockFrom, checked, onCheck }: {
  stops: readonly StopRow[]
  /** The stored measurement the rows were placed by, on a read that could not measure the clock (D-380). */
  clockFrom: Measurement | null
  checked: boolean
  onCheck: (on: boolean) => void
}) {
  const words = useWords(DAY_SYNC_WORDS)
  const stop = useWords(STOP_WORDS)
  const nameOf = useKindName()
  /** The kind these cards are — the one an opening deal fills — asked of the registry, never named (rule 7). */
  const filled = kindFilledFrom('DEAL', 'opening')
  const kindName = filled === null ? '' : nameOf(filled.id)
  if (stops.length === 0) return null

  return (
    <div data-sync-stops>
      <label className={styles.pick}>
        <input type="checkbox" checked={checked} onChange={(event) => { onCheck(event.target.checked) }} />
        {words.stopAll(stops.length)}
      </label>
      <ul className={styles.rows}>
        {stops.map((row) => {
          const price = (value: string | number | undefined): ReactNode =>
            typeof value === 'number' ? <bdi dir="ltr">{formatScaled(value, row.scale)}</bdi> : null
          const pair = (sl: string | number | undefined, tp: string | number | undefined): ReactNode => (
            <>{sl !== undefined && <>{stop.stop} {price(sl)} </>}{tp !== undefined && <>{stop.target} {price(tp)}</>}</>
          )
          const source = StopSourceSchema.safeParse(row.fills.stop_source)
          const { fills } = row
          return (
            <li className={styles.row} key={row.ticket} data-sync-stop={row.ticket} dir="auto">
              <bdi dir="auto">{`${kindName} ${clockTime(row.card.occurred_at)}`}</bdi>
              {fills.stop_price_scaled !== undefined && (
                <> — {stop.whenSet} {price(fills.stop_price_scaled)} {source.success && stop.source[source.data]}
                  {row.seconds_without_stop !== null && <>, {stop.withoutStop(durationText(row.seconds_without_stop, stop.units))}</>}</>
              )}
              {fills.target_price_scaled !== undefined && <> · {stop.target} {price(fills.target_price_scaled)}</>}
              {(fills.startup_stop_scaled ?? fills.startup_target_scaled) !== undefined && (
                <> · {stop.startup} {pair(fills.startup_stop_scaled, fills.startup_target_scaled)}</>
              )}
              {(fills.close_stop_scaled ?? fills.close_target_scaled) !== undefined && (
                <> · {stop.atClose} {pair(fills.close_stop_scaled, fills.close_target_scaled)}</>
              )}
              {row.clock_assumed && <ClockAssumedNote from={clockFrom} />}
              {row.dropped && <p className={styles.note}>{words.stopDropped}</p>}
              {row.keeps.map((kept) => (
                <p key={kept.column} className={styles.note}>
                  {words.stopKept(`${kept.column === 'stop_price_scaled' ? stop.stop : stop.target} ${formatScaled(kept.typed, row.scale)}`)}
                </p>
              ))}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
