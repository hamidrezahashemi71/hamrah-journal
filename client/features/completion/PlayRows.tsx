import { useState } from 'react'

import type { CompletionRow } from '../../../shared/schemas/completion.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Money, useToast } from '../../design/index.ts'
import { useKindName } from '../cards/kinds/index.ts'
import { clockTime } from '../cards/time.ts'
import { jalaliDayLabel } from '../journal/jalali.ts'
import { tagPlays } from '../plays/api.ts'
import { PLAY_WORDS } from '../plays/locale/index.ts'
import { PlayChips } from '../plays/PlayChips.tsx'
import { COMPLETION_WORDS } from './locale/index.ts'
import styles from './Completion.module.css'

/**
 * **The range's cards with no play, one press each** (PLAYS-1B item 1, his brief; D-996). A row says enough to recognise
 * the card — its day in both calendars and its time, its kind, side, symbol and entry, what became of it (a closed
 * trade's net, else its state in words) and its plan's text on one line — and the plays as chips, «بدون پلی» last.
 *
 * **One press settles it**: PLAY-1A's own write (`tagPlays`) with `with_plan`, so a trade takes its blank plan along (his
 * Q1); a play already set is never replaced. «پلی ثبت شد» says so and the row leaves at once (`onSettled`), before the
 * list is read again; a card the server found already holding a play leaves with words saying it was left as it was. A
 * press that fails says why in a toast, and the row stays (UX rule 4).
 */
export function PlayRows({ accountId, currency, rows, onSettled }: {
  readonly accountId: string
  readonly currency: string
  readonly rows: readonly CompletionRow[]
  readonly onSettled: (cardId: string) => void
}) {
  return (
    <ul className={styles.rows} data-completion-rows>
      {rows.map((row) => <PlayRow key={row.card_id} accountId={accountId} currency={currency} row={row} onSettled={onSettled} />)}
    </ul>
  )
}

function PlayRow({ accountId, currency, row, onSettled }: {
  readonly accountId: string
  readonly currency: string
  readonly row: CompletionRow
  readonly onSettled: (cardId: string) => void
}) {
  const words = useWords(COMPLETION_WORDS)
  const plays = useWords(PLAY_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const [busy, setBusy] = useState(false)
  const press = async (setupId: string): Promise<void> => {
    if (setupId === '' || busy) return
    setBusy(true)
    try {
      const answer = await tagPlays(accountId, { card_ids: [row.card_id], setup_id: setupId, with_plan: true })
      const tagged = answer.tagged.includes(row.card_id)
      say({ key: 'play-tag', tone: tagged ? 'success' : 'info', text: tagged ? plays.untagged.saved : words.kept })
      onSettled(row.card_id)
    } catch (cause) {
      say({ key: 'play-tag', tone: 'error', text: plays.untagged.failed(errorText(cause, '')) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <li className={styles.row} data-completion-row={row.card_id}>
      <RowFacts row={row} currency={currency} />
      {row.plan_text !== '' && <p className={styles.text} dir="auto" data-completion-text>{row.plan_text}</p>}
      <PlayChips name={`complete-${row.card_id}`} variant="bare" value="" onChange={(setupId) => { void press(setupId) }} />
    </li>
  )
}

/** The row's one line of facts — quiet ink, Latin tabular figures, each run isolated in its own direction (law 1, law 3). */
export function RowFacts({ row, currency }: { readonly row: CompletionRow; readonly currency: string }) {
  const words = useWords(COMPLETION_WORDS)
  const plays = useWords(PLAY_WORDS)
  const nameOf = useKindName()
  const net = row.net_minor
  return (
    <p className={styles.facts}>
      <bdi className="tabular" dir="ltr">{row.journal_day}</bdi>
      <span>{jalaliDayLabel(row.journal_day)}</span>
      <bdi className="tabular" dir="ltr">{clockTime(row.occurred_at)}</bdi>
      <bdi className={styles.hashtag} dir="auto">{nameOf(row.kind)}</bdi>
      {row.direction !== null && <span>{plays.side[row.direction]}</span>}
      {row.symbol !== null && <bdi dir="ltr">{row.symbol}</bdi>}
      {row.entry !== null && <bdi className="tabular" dir="ltr">{row.entry}</bdi>}
      <span className={styles.result} data-completion-result={row.state}>
        {net === null ? words.state[row.state] : <Money minor={Math.abs(net)} tone={net > 0 ? 'profit' : net < 0 ? 'loss' : 'plain'} signed={net !== 0} currency={currency} />}
      </span>
    </p>
  )
}
