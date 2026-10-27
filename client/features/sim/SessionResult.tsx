import { useEffect, useState } from 'react'

import type { SimDayResult } from '../../../shared/sim/result.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Dialog } from '../../design/index.ts'
import { ReviewFacts } from '../day-review/ReviewFacts.tsx'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { readSimResult } from './api.ts'
import { SIM_WORDS } from './locale/index.ts'
import styles from './TransportBar.module.css'

type Read = { readonly state: 'loading' } | { readonly state: 'ready'; readonly result: SimDayResult } | { readonly state: 'failed'; readonly why: string }

/**
 * **The played day's result, on one screen** (SIM-3 item 5, D-757): trades, R, adherence, the missed setups and their
 * verdicts, the moods, the gates that fired — the daily review's own facts block (`ReviewFacts`), so every figure is
 * the one the review would freeze — tagged as the simulator's, with «روز بعد». Opened by the transport bar.
 */
export function SessionResult({ accountId, day, revealed, onNextDay, onClose }: {
  accountId: string
  day: string
  /** The date may be said: a day played openly, or a random day he ended with «پایان روز» (SIM-3d, D-759). */
  revealed: boolean
  onNextDay: () => void
  onClose: () => void
}) {
  const words = useWords(SIM_WORDS).result
  const [read, setRead] = useState<Read>({ state: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    readSimResult(accountId, day, controller.signal)
      .then((result) => { setRead({ state: 'ready', result }) })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setRead({ state: 'failed', why: cause instanceof Error ? cause.message : String(cause) }) })
    return () => { controller.abort() }
  }, [accountId, day])

  return (
    <Dialog
      open onClose={onClose}
      title={<>{words.title} <span className={styles.name} data-sim-result-mode={read.state === 'ready' ? read.result.mode : 'SIM'}>{words.tag}</span></>}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{words.close}</Button>
          <Button variant="primary" data-sim-result-next onClick={onNextDay}>{words.nextDay}</Button>
        </>
      }
    >
      <div data-sim-result={revealed ? day : 'veiled'}>
        {revealed ? <p className={styles.said} data-sim-result-date><bdi dir="ltr">{day}</bdi> · {jalaliDayLabel(day)}</p> : null}
        {read.state === 'loading' ? <p className={styles.said}>{words.loading}</p>
          : read.state === 'failed' ? <p className={styles.down} role="alert">{words.failed(read.why)}</p>
          : <ReviewFacts facts={read.result.facts} currency={read.result.currency} />}
      </div>
    </Dialog>
  )
}
