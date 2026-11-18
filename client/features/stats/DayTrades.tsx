import { useState } from 'react'

import { settlementCounts, type CardKindId } from '../../../shared/card-kinds/index.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { readStats } from './api.ts'
import { STATS_WORDS } from './locale/index.ts'
import { TradeTable } from './TradeTable.tsx'
import styles from './Stats.module.css'

/**
 * **The day's closed trades, folded, on the journal page** (UX-10B item 7, D-1018): «آمار»'s one table over this day
 * alone, through «آمار»'s own read. Folded by default and **read only once he opens it**; drawn only on a day holding a
 * #trade, by the registry's count. It lists what the read's range means — the closed trades **filed under this day**: an
 * open trade is not here, and a trade opened yesterday and closed today is on yesterday's page.
 */
export function DayTrades({ accountId, day, cards }: { accountId: string; day: string; cards: readonly { readonly kind: CardKindId }[] }) {
  const words = useWords(STATS_WORDS)
  const [open, setOpen] = useState(false)
  const counts = settlementCounts(cards.map((card) => card.kind))
  if (counts === null || counts.opened === 0) return null
  return (
    <details className={`${styles.details} ${styles.dayTrades}`} data-day-trades onToggle={(event) => { setOpen(event.currentTarget.open) }}>
      <summary>{words.dayTrades.summary}</summary>
      {open && <DayTradesRead accountId={accountId} day={day} />}
    </details>
  )
}

function DayTradesRead({ accountId, day }: { accountId: string; day: string }) {
  const words = useWords(STATS_WORDS)
  const common = useWords(COMMON_WORDS)
  const report = useResource((signal) => readStats(accountId, day, day, signal), [accountId, day], { refetch: 'on-day-change' })
  if (report.error !== null) {
    return (
      <p className={styles.quiet} role="alert">
        {words.dayTrades.loadError}{' '}
        <Button variant="ghost" size="sm" onClick={report.reload}>{common.tryAgain}</Button>
      </p>
    )
  }
  if (report.data === null) return <p className={styles.quiet}>{common.loading}</p>
  if (report.data.trades.length === 0) return <p className={styles.quiet}>{words.dayTrades.none}</p>
  return <TradeTable rows={report.data.trades} currency={report.data.currency} accountId={accountId} when="time" />
}
