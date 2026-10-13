import { useState } from 'react'

import type { ExportAnswer } from '../../../shared/schemas/day-review.ts'
import { ltr } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Field, TextInput } from '../../design/index.ts'
import { exportForAi } from './api.ts'
import { DAY_REVIEW_WORDS } from './locale/index.ts'
import styles from './DayReview.module.css'

/**
 * **«خروجی برای AI»** (owner's item 9, D-542): the day he is on, or a range, written to the export folder as
 * `day.md`, `trades.csv` and `images\` per day — for him to open with Claude. The journal calls no AI itself.
 *
 * One press exports the day shown. The two dates are there for a range, and say so by starting on that day: the plain
 * native date boxes the rest of the app uses, no presets, and the answer is one line — how many days were written and
 * how many had no card. `after` is what a save's own export answered, shown the same way.
 */
export function ExportForAi({ accountId, day, after }: { accountId: string; day: string; after?: ExportAnswer | undefined }) {
  const words = useWords(DAY_REVIEW_WORDS).export
  const [range, setRange] = useState(false)
  const [from, setFrom] = useState(day)
  const [to, setTo] = useState(day)
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<ExportAnswer | null>(null)
  const shown = answer ?? after ?? null

  const run = async (first: string, last: string): Promise<void> => {
    setBusy(true)
    try {
      setAnswer(await exportForAi(accountId, first, last))
    } catch (cause: unknown) {
      setAnswer({ ok: false, error: cause instanceof Error ? cause.message : '' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.export} data-export-for-ai>
      <div className={styles.buttons}>
        <Button variant="ghost" size="sm" disabled={busy} data-export-day onClick={() => { void run(day, day) }}>{words.button}</Button>
        <Button variant="ghost" size="sm" disabled={busy} aria-expanded={range} onClick={() => { setRange((open) => !open) }}>{words.range}</Button>
      </div>
      {range && (
        <div className={styles.range}>
          <Field label={words.from}>{({ id }) => <TextInput id={id} type="date" dir="ltr" value={from} max={to} onChange={(event) => { setFrom(event.target.value) }} />}</Field>
          <Field label={words.to}>{({ id }) => <TextInput id={id} type="date" dir="ltr" value={to} min={from} onChange={(event) => { setTo(event.target.value) }} />}</Field>
          <Button variant="secondary" size="sm" disabled={busy || from === '' || to === '' || from > to} data-export-range onClick={() => { void run(from, to) }}>{words.run}</Button>
        </div>
      )}
      {shown !== null && (
        <p className={shown.ok ? styles.quiet : styles.error} role="status" data-export-answer={shown.ok ? 'written' : 'failed'}>
          {shown.ok ? words.done(shown.written.length, shown.skipped.length, shown.written.length === 1 ? ltr(shown.written[0] ?? '') : null) : words.failed(shown.error)}
        </p>
      )}
    </div>
  )
}
