import { useState, type KeyboardEvent } from 'react'

import type { SyncChoice } from '../../../shared/day-sync/proposal.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { DaySyncAnswer } from '../../../server/http/day-sync.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { TERMINAL_WORDS } from '../terminal/locale/index.ts'
import { applyDaySync, readDaySync } from './api.ts'
import { choose, defaultPicks, picked, type Picks } from './picks.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import { SyncRows } from './SyncRows.tsx'
import styles from './SyncDay.module.css'

/**
 * **"Sync this day with MetaTrader"** (day 23A-2, HAMRAH_DAY_SYNC_SPEC §2–§3) — the control in the day's bar,
 * and the preview it opens.
 *
 * The terminal proposes, he decides, at the granularity of a day: the panel reads on open and on "Read again"
 * (never on a timer), shows every write it would make with a choice he can change — write, skip, or link to a card
 * he typed (23B-1) — and one confirm writes them in one transaction. The server re-reads and recomputes before writing, and refuses a confirm made
 * against a preview that is no longer true — answering with the new preview, which this panel then shows.
 */
interface SyncDayProps {
  account: Account
  /** The tab he is on: the only day the sync reads for and writes to (§2). */
  day: string
  /** Cards were written: the day re-reads, and so does the fill panel beside this one. */
  onSynced: () => void
}

export function SyncDay(props: SyncDayProps) {
  const words = useWords(DAY_SYNC_WORDS)
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="ghost" size="sm" data-day-sync onClick={() => { setOpen(true) }}>
        {words.open}
      </Button>
      {open && <SyncPanel {...props} onClose={() => { setOpen(false) }} />}
    </>
  )
}

/** What he has chosen, for one preview: a new fingerprint starts again from the preview's own defaults. */
interface PicksFor {
  readonly fingerprint: string | null
  readonly picks: Picks
  /** The rows he said were taken from the `#plan` he typed beside them (D-326). Empty by default. */
  readonly withPlan: ReadonlySet<string>
}

function SyncPanel({ account, day, onSynced, onClose }: SyncDayProps & { onClose: () => void }) {
  const words = useWords(DAY_SYNC_WORDS)
  const terminal = useWords(TERMINAL_WORDS)
  const common = useWords(COMMON_WORDS)
  const [reads, setReads] = useState(0)
  const read = useResource((signal) => readDaySync(day, account.id, signal), [day, account.id, reads])
  /** A 409's new preview, shown in place of the read until he reads again. */
  const [fresh, setFresh] = useState<DaySyncAnswer | null>(null)
  const [chosen, setChosen] = useState<PicksFor>({ fingerprint: null, picks: new Map(), withPlan: new Set() })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const answer = fresh ?? read.data
  const proposal = answer?.proposal ?? null
  const rows = proposal?.ok === true ? proposal.rows : []
  const current = chosen.fingerprint === answer?.fingerprint
  const picks: Picks = current ? chosen.picks : defaultPicks(rows)
  const withPlan: ReadonlySet<string> = current ? chosen.withPlan : new Set()
  const { ticked, linked, with_plan } = picked(rows, picks, withPlan)
  const count = ticked.length + linked.length

  const reload = (): void => {
    setFresh(null)
    setMessage(null)
    setReads((count) => count + 1)
  }

  /** A trade recorded from a plan row of this sync travels with it (`picks.ts`; the server refuses the pair too). */
  const onChoose = (ticket: string, choice: SyncChoice): void => {
    setChosen({ fingerprint: answer?.fingerprint ?? null, picks: choose(rows, picks, ticket, choice), withPlan })
  }
  const onPlan = (ticket: string, on: boolean): void => {
    const next = new Set(withPlan)
    if (on) next.add(ticket)
    else next.delete(ticket)
    setChosen({ fingerprint: answer?.fingerprint ?? null, picks, withPlan: next })
  }

  const confirm = async (): Promise<void> => {
    if (busy || answer?.fingerprint == null || count === 0) return
    setBusy(true)
    const result = await applyDaySync(day, account.id, answer.fingerprint, { ticked, linked, with_plan })
    setBusy(false)
    if (result.state === 'written') {
      onSynced()
      setFresh(null)
      setReads((count) => count + 1)
      setMessage(linked.length === 0 ? words.written(ticked.length) : words.writtenAndLinked(ticked.length, linked.length))
    } else if (result.state === 'changed') {
      setFresh(result.answer)
      setMessage(words.changed)
    } else {
      setMessage(result.message)
    }
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') onClose()
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void confirm()
  }

  return (
    <section className={styles.panel} aria-label={words.title} data-day-sync-panel onKeyDown={onKeyDown}>
      <header className={styles.head}>
        <h3 className={styles.title}>{words.title}</h3>
        <Button variant="ghost" size="sm" onClick={reload} disabled={read.loading || busy}>{words.refresh}</Button>
        <Button variant="ghost" size="sm" onClick={onClose}>{words.close}</Button>
      </header>
      <p className={styles.muted}>{words.note}</p>
      {message !== null && <p className={styles.status} role="status">{message}</p>}

      {read.error !== null && fresh === null ? (
        <p className={styles.error} role="alert">
          {read.error}{' '}
          <Button variant="ghost" size="sm" onClick={reload}>{common.tryAgain}</Button>
        </p>
      ) : answer === null || (read.loading && fresh === null) ? (
        <p className={styles.muted}>{words.reading}</p>
      ) : answer.reading.state === 'absent' ? (
        <p className={styles.muted} role="status">{terminal.absent[answer.reading.reason]}</p>
      ) : answer.reading.state === 'unreadable' || answer.reading.state === 'refused' ? (
        <p className={styles.error} role="alert">
          {terminal.unreadable} <bdi dir="ltr">{answer.reading.detail}</bdi>
        </p>
      ) : proposal === null ? null : !proposal.ok ? (
        <p className={styles.error} role="alert">
          {proposal.refusal.reason === 'clock' ? words.clockRefused : words.bindingRefused}
        </p>
      ) : (
        <>
          <SyncRows proposal={proposal} picks={picks} onChoose={onChoose} withPlan={withPlan} onPlan={onPlan} currency={account.currency} />
          {proposal.rows.length > 0 && (
            <div className={styles.actions}>
              <Button variant="primary" size="sm" onClick={() => { void confirm() }} disabled={busy || count === 0}>
                {busy ? words.writing : linked.length === 0 ? words.write(ticked.length) : words.confirm(ticked.length, linked.length)}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
