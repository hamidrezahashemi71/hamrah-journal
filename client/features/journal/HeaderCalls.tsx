import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { DisclosureButton, RecentChanges, type ChangeRow } from '../../design/index.ts'
import { ContextToggle } from '../day-context/ContextToggle.tsx'
import { clockOf } from '../day-context/history.ts'
import { DAY_CONTEXT_WORDS } from '../day-context/locale/index.ts'
import type { Resource } from '../../app/useResource.ts'
import type { DayContextsView } from '../../../shared/schemas/day-context.ts'
import { MoodControl } from '../day-mood/MoodControl.tsx'
import { DAY_MOOD_WORDS } from '../day-mood/locale/index.ts'
import { MoodIcon } from '../day-mood/moods.tsx'
import { useDayMoods } from '../day-mood/useDayMoods.ts'
import { JOURNAL_WORDS } from './locale/index.ts'
import styles from './HeaderCalls.module.css'

/**
 * **What he sets from the header, and its history** (FIELD-1F, D-614; owner's answer Q1): two of the header's fixed
 * rows. The context row holds «ساختار روز» and, at its end, «حال و هوا»; the line under it holds both histories'
 * buttons side by side — «تاریخچهٔ ساختار ▸» · «حال و هوا ▸» — and an opened panel stacks beneath. Collapsed, the line
 * is as tall as the tile line «از سقف» gave back, so the header keeps its height (BUG-2, D-569); opened, it grows by
 * his own press, as the news strip does.
 *
 * Each day's calls and moods are read once and handed down, so the chip and the history cannot disagree — the calls by
 * `MonthHeader` since UX-6A (D-809), whose folded «وضعیت روز» line says the context in force from the same read.
 */
export function HeaderCalls({ accountId, day, calls }: { accountId: string; day: string; calls: Resource<DayContextsView | null> }) {
  const words = useWords(JOURNAL_WORDS).header
  const contextWords = useWords(DAY_CONTEXT_WORDS)
  const moodWords = useWords(DAY_MOOD_WORDS)
  const moods = useDayMoods(accountId, day)
  const [open, setOpen] = useState<{ readonly context: boolean; readonly mood: boolean }>({ context: false, mood: false })

  // On a day naming more than one symbol each line starts with its call's symbol, or «همهٔ نمادها» for one from before the
  // symbols (DAY-SYMBOLS-1, D-1218); a one-symbol day's lines are as before.
  const manySymbols = (calls.data?.symbols.length ?? 0) > 1
  const contextRows: ChangeRow[] = (calls.data?.rows ?? []).toReversed().map((call) => ({
    key: call.id,
    content: <>{manySymbols && <>{call.symbol === null ? <span>{contextWords.everySymbol}</span> : <bdi dir="ltr">{call.symbol}</bdi>} · </>}<span className="tabular">{clockOf(call.set_at)}</span> · <span>{contextWords.context[call.context]}</span>{call.source === 'RECHECK' && <> · <span data-context-call-recheck>{contextWords.recheck.history}</span></>}{call.note !== '' && <> · <bdi dir="auto">{call.note}</bdi></>}</>,
  }))
  const moodRows: ChangeRow[] = (moods.data?.rows ?? []).toReversed().map((row) => ({
    key: row.id,
    content: <><span className="tabular">{clockOf(row.at)}</span> · <MoodIcon mood={row.mood} /><span>{moodWords.names[row.mood]}</span>{row.note !== null && <> · <bdi dir="auto">{row.note}</bdi></>}</>,
  }))

  const contextId = `context-history-${day}`
  const moodId = `mood-history-${day}`
  return (
    <>
      <div className={styles.contextRow} data-header-row="context">
        <ContextToggle accountId={accountId} day={day} calls={calls} />
        <MoodControl accountId={accountId} day={day} moods={moods} />
      </div>
      <div className={styles.historyRow} data-header-row="history">
        <span className={styles.buttons}>
          <DisclosureButton open={open.context} controls={contextId} onToggle={() => { setOpen({ ...open, context: !open.context }) }} data-history-toggle="context">
            {words.contextHistory}
          </DisclosureButton>
          <span aria-hidden="true">·</span>
          <DisclosureButton open={open.mood} controls={moodId} onToggle={() => { setOpen({ ...open, mood: !open.mood }) }} data-history-toggle="mood">
            {words.moodHistory}
          </DisclosureButton>
        </span>
        {open.context && (
          <RecentChanges
            id={contextId} label={words.contextHistory} rows={contextRows} empty={contextWords.unset}
            allLabel={words.all(contextRows.length)} dialogTitle={words.allContext(day)} data-history-panel="context"
          />
        )}
        {open.mood && (
          <RecentChanges
            id={moodId} label={words.moodHistory} rows={moodRows} empty={moodWords.unset}
            allLabel={words.all(moodRows.length)} dialogTitle={words.allMood(day)} data-history-panel="mood"
          />
        )}
      </div>
    </>
  )
}
