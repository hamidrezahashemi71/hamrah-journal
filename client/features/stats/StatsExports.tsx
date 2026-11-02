import { useState } from 'react'

import type { CsvAnswer, StatsExportAnswer } from '../../../shared/schemas/stats.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { DAY_REVIEW_WORDS } from '../day-review/locale/index.ts'
import { exportWeek, saveCsv } from './api.ts'
import { STATS_WORDS } from './locale/index.ts'
import styles from './Stats.module.css'

type Said = { readonly ok: boolean; readonly text: string; readonly folder?: string }

/**
 * **«خروجی برای AI» and «ذخیرهٔ CSV», side by side** (the brief's no-terminal amendment; D-899) — the range shown, each one
 * press. The CSV is `pnpm export:analytics`'s own export into a folder Windows' dialog asks for; the AI export is the
 * day review's packages and `stats.md` beside them. Where each went is a line that stays (a result with figures is a
 * state, D-818), never a toast.
 */
export function StatsExports({ accountId, from, to }: { accountId: string; from: string; to: string }) {
  const words = useWords(STATS_WORDS).exports
  const ai = useWords(DAY_REVIEW_WORDS).export.button
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<Said | null>(null)

  const run = async (press: () => Promise<Said>): Promise<void> => {
    setBusy(true)
    setSaid(null)
    try {
      setSaid(await press())
    } catch (cause: unknown) {
      setSaid({ ok: false, text: words.failed(cause instanceof Error ? cause.message : '') })
    } finally {
      setBusy(false)
    }
  }
  const csvText = (answer: CsvAnswer): Said =>
    answer.ok ? { ok: true, text: words.csvDone, folder: answer.folder } : { ok: false, text: answer.picked ? words.csvRefused(answer.error) : words.csvNone }
  const aiText = (answer: StatsExportAnswer): Said =>
    answer.ok ? { ok: true, text: words.aiDone(answer.written.length), folder: answer.stats } : { ok: false, text: words.failed(answer.error) }

  return (
    <section className={styles.exports} data-stats-section="exports">
      <div className={styles.buttons}>
        <Button variant="ghost" size="sm" disabled={busy} data-stats-ai onClick={() => { void run(async () => aiText(await exportWeek(accountId, from, to))) }}>{ai}</Button>
        <Button variant="ghost" size="sm" disabled={busy} data-stats-csv onClick={() => { void run(async () => csvText(await saveCsv(accountId, from, to))) }}>{words.csv}</Button>
      </div>
      {said !== null && <p className={said.ok ? styles.quiet : styles.error} role="status" data-stats-answer={said.ok ? 'written' : 'not-written'}>
          {said.text}{said.folder === undefined ? null : <> <bdi dir="ltr">{said.folder}</bdi></>}
        </p>}
    </section>
  )
}
