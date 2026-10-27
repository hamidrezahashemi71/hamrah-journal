import { useEffect, useState } from 'react'

import { useWords } from '../../../../app/locale/useWords.ts'
import { Button } from '../../../../design/index.ts'
import { readQuote } from '../../../calculator/quoteApi.ts'
import { RISK_WORDS } from '../../risk/locale/index.ts'
import type { Direction } from '../../risk/types.ts'
import { liveEntryAge, liveEntryBlock, pressLiveEntry, type LiveEntryRead } from './liveEntry.ts'
import styles from './LiveEntry.module.css'

/**
 * **«قیمت لحظه‌ای» under the plan's entry box** (PLAN-2 item 1, D-766): his press reads MetaTrader's quote once and
 * puts the side that fills — Ask for a buy, Bid for a sell — in the box, with how old it is beside it. Greyed, with the
 * reason, before there is a symbol and a side, and after a press that found no price. **Nothing here reads on its
 * own**; the one-second clock only counts the age of a price already taken, and only while it is in the box.
 * In SIM the quote route reads the simulator's own ticker (the replay connector's `/quote`), so nothing here knows.
 */
export function LiveEntry({ accountId, symbol, direction, entryText, place }: {
  accountId: string
  symbol: string | null
  direction: Direction | null
  entryText: string
  place: (text: string) => void
}) {
  const words = useWords(RISK_WORDS).liveEntry
  const [last, setLast] = useState<LiveEntryRead | null>(null)
  const [busy, setBusy] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const age = liveEntryAge(last, symbol, entryText, nowMs)
  const counting = age !== null

  useEffect(() => {
    if (!counting) return
    const clock = window.setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => { window.clearInterval(clock) }
  }, [counting])

  const block = liveEntryBlock(symbol, direction, last)
  const reason = block === null ? null : block === 'no-symbol' ? words.noSymbol : block === 'no-side' ? words.noSide : words.absent[block]
  const press = async (): Promise<void> => {
    if (symbol === null || direction === null) return
    setBusy(true)
    try {
      const read = await pressLiveEntry({ symbol, direction, read: () => readQuote(accountId, symbol, new AbortController().signal), place })
      setNowMs(Date.now())
      setLast(read)
    } finally {
      setBusy(false)
    }
  }

  return (
    <p className={styles.line} data-live-entry>
      <Button
        variant="ghost" size="sm" disabled={block !== null || busy} data-live-entry-press
        {...(reason !== null ? { title: reason } : {})}
        onClick={() => { void press() }}
      >
        {words.button}
      </Button>
      {age !== null && <span className={styles.age} data-live-entry-age={age}>{words.age(age)}</span>}
      {reason !== null && block !== 'no-symbol' && block !== 'no-side' && <span className={styles.reason} role="status" data-live-entry-absent={block}>{reason}</span>}
    </p>
  )
}
