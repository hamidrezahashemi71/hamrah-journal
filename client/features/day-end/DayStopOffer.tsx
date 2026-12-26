import { useState } from 'react'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { DayLoss } from '../../../shared/live-guard/ceiling.ts'
import type { DayRulesToday } from '../../../shared/schemas/day-mood.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { DAY_RULES_CHANGED, useDayRules } from '../day-rules/index.ts'
import { DayEndDialog } from './DayEndButton.tsx'
import { DAY_END_WORDS } from './locale/index.ts'
import styles from './DayEnd.module.css'

/**
 * **The day stop's offer** (SIZE-CEIL-1, D-1257; SCAN-2_PLAN §C5) — one line on today's page once the day's losing trades have
 * reached his number, naming each by its symbol and the broker's time of its close (never its money: a hidden balance stays
 * hidden). Its press opens «پایان روز»'s own dialog with «دو معامله» picked. **The end is his press there**: nothing here ends
 * the day, and no gate and no guard rule reads it. Gone once the day is ended, and never said while the stop is not known.
 */
export function DayStopOffer({ accountId, status }: { readonly accountId: string; readonly status: GuardStatus | null }) {
  const rules = useDayRules(accountId)
  const [open, setOpen] = useState(false)
  const losses = stopOffered(status, rules, accountId)
  if (losses === null || rules === null) return null
  const ask = (): void => {
    window.dispatchEvent(new Event(DAY_RULES_CHANGED)) // the orders' count read again as it opens, as the square's press does (rule 6)
    setOpen(true)
  }
  return (
    <>
      <DayStopLine losses={losses} onPress={ask} />
      {open && <DayEndDialog accountId={accountId} liveOrders={rules.live_orders} paused={rules.pause !== null} picked="TWO_TRADES" onClose={() => { setOpen(false) }} />}
    </>
  )
}

/** The losing trades that stopped the day, or null: not reached, not known, another account's read, or the day already ended. */
export function stopOffered(status: GuardStatus | null, rules: Pick<DayRulesToday, 'day' | 'day_end'> | null, accountId: string): readonly DayLoss[] | null {
  if (status?.state !== 'watching' || status.account_id !== accountId || status.ceilings === undefined || status.ceilings.day_stop_at === null) return null
  // The day the guard judged is the day the rules are of: around the broker's midnight one of the two may be a read behind.
  return rules === null || rules.day !== status.broker_day || rules.day_end !== null ? null : status.ceilings.day_losses
}

export function DayStopLine({ losses, onPress }: { readonly losses: readonly DayLoss[]; readonly onPress: () => void }) {
  const words = useWords(DAY_END_WORDS).stop
  return (
    <p className={styles.offer} role="status" data-day-stop-offer>
      <span>{words.reached(losses.map((loss) => `${loss.symbol} ${loss.closed_broker.slice(11, 16)}`))}</span>
      <Button variant="ghost" size="sm" aria-haspopup="dialog" data-day-stop-press onClick={onPress}>{words.ask}</Button>
    </p>
  )
}
