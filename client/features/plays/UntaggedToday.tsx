import { useState } from 'react'

import type { UntaggedTrade } from '../../../shared/schemas/play-tag.ts'
import { useResource } from '../../app/useResource.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { useToast } from '../../design/index.ts'
import { clockTime } from '../cards/time.ts'
import { readUntaggedToday, tagPlays } from './api.ts'
import { PLAY_WORDS } from './locale/index.ts'
import { PlayChips } from './PlayChips.tsx'
import styles from './UntaggedToday.module.css'

/**
 * **Today's untagged trades, under «روز تمام شد»** (PLAY-1A item 1.3; the owner's ruling Q3, D-993). Drawn only once he
 * has ended the day — never in-session, where R17 already speaks and a trade is never blocked — and only while a trade
 * of the day names no play: one row each (time · side · symbol) and the plays as chips, «بدون پلی» last. **One press
 * settles a trade**: its play is written into the blank (`tagPlays`; a play he set is never replaced), «پلی ثبت شد»
 * says so, and the row leaves as the list is read again. A press that fails says why in a toast; the row stays (UX rule 4).
 *
 * A row of the strip of its own, under the sizing row, so the day's other lines keep their height (D-569); quiet ink, no
 * colour of its own (law 1, law 8) — a reminder at the day's end, not an alarm.
 */
export function UntaggedToday({ accountId }: { accountId: string }) {
  const words = useWords(PLAY_WORDS)
  const today = useResource((signal) => readUntaggedToday(accountId, signal), [accountId], { refetch: 'on-day-change' })
  const trades = today.data?.trades ?? []
  if (!(today.data?.ended ?? false) || trades.length === 0) return null
  return (
    <section className={styles.list} aria-label={words.untagged.title(trades.length)} data-untagged-today>
      <p className={styles.title}>{words.untagged.title(trades.length)}</p>
      <ul className={styles.rows}>
        {trades.map((trade) => <UntaggedRow key={trade.card_id} accountId={accountId} trade={trade} onTagged={today.reload} />)}
      </ul>
    </section>
  )
}

function UntaggedRow({ accountId, trade, onTagged }: { accountId: string; trade: UntaggedTrade; onTagged: () => void }) {
  const words = useWords(PLAY_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const [busy, setBusy] = useState(false)
  const press = async (setupId: string): Promise<void> => {
    if (setupId === '' || busy) return
    setBusy(true)
    try {
      await tagPlays(accountId, { card_ids: [trade.card_id], setup_id: setupId })
      say({ key: 'play-tag', tone: 'success', text: words.untagged.saved })
      onTagged()
    } catch (cause) {
      say({ key: 'play-tag', tone: 'error', text: words.untagged.failed(errorText(cause, '')) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className={styles.row} data-untagged-trade={trade.card_id}>
      <span className={styles.what}>
        <bdi className="tabular" dir="ltr">{clockTime(trade.occurred_at)}</bdi>
        {trade.direction !== null && <span>{words.side[trade.direction]}</span>}
        {trade.symbol !== null && <bdi dir="ltr">{trade.symbol}</bdi>}
      </span>
      <PlayChips name={`untagged-${trade.card_id}`} variant="bare" value="" onChange={(setupId) => { void press(setupId) }} />
    </li>
  )
}
