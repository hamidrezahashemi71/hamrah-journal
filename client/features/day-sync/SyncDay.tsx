import { useState, type KeyboardEvent } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import type { DaySyncAnswer } from '../../../server/http/day-sync.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { TERMINAL_WORDS } from '../terminal/locale/index.ts'
import { applyDaySync, readDaySync } from './api.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import { SyncRows } from './SyncRows.tsx'
import styles from './SyncDay.module.css'

/**
 * **"Sync this day with MetaTrader"** (day 23A-2, HAMRAH_DAY_SYNC_SPEC §2–§3) — the control in the day's bar,
 * and the preview it opens.
 *
 * The terminal proposes, he decides, at the granularity of a day: the panel reads on open and on "Read again"
 * (never on a timer), shows every write it would make with a tick he can take away, and one confirm writes the
 * ticked rows in one transaction. The server re-reads and recomputes before writing, and refuses a confirm made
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

/** Which rows he has ticked, for one preview: a new fingerprint starts again from the preview's own ticks. */
interface Picks {
  readonly fingerprint: string | null
  readonly ticked: ReadonlySet<string>
}

function SyncPanel({ account, day, onSynced, onClose }: SyncDayProps & { onClose: () => void }) {
  const words = useWords(DAY_SYNC_WORDS)
  const terminal = useWords(TERMINAL_WORDS)
  const common = useWords(COMMON_WORDS)
  const [reads, setReads] = useState(0)
  const read = useResource((signal) => readDaySync(day, account.id, signal), [day, account.id, reads])
  /** A 409's new preview, shown in place of the read until he reads again. */
  const [fresh, setFresh] = useState<DaySyncAnswer | null>(null)
  const [picks, setPicks] = useState<Picks>({ fingerprint: null, ticked: new Set() })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const answer = fresh ?? read.data
  const proposal = answer?.proposal ?? null
  const ticked: ReadonlySet<string> =
    picks.fingerprint === answer?.fingerprint
      ? picks.ticked
      : new Set(proposal?.ok === true ? proposal.rows.filter((row) => row.ticked).map((row) => row.ticket) : [])

  const reload = (): void => {
    setFresh(null)
    setMessage(null)
    setReads((count) => count + 1)
  }

  /**
   * A trade recorded from a plan row of this sync travels with it: ticking the trade ticks its plan, and
   * unticking the plan unticks its trades — written alone, the trade would land unlinked for good (the server
   * refuses that pair too).
   */
  const toggle = (ticket: string): void => {
    const rows = proposal?.ok === true ? proposal.rows : []
    const planOf = (row: (typeof rows)[number]) => (row.plan !== null && 'row_ticket' in row.plan ? row.plan.row_ticket : null)
    const next = new Set(ticked)
    if (next.has(ticket)) {
      next.delete(ticket)
      for (const row of rows) if (planOf(row) === ticket) next.delete(row.ticket)
    } else {
      next.add(ticket)
      const plan = rows.find((row) => row.ticket === ticket)
      const planTicket = plan === undefined ? null : planOf(plan)
      if (planTicket !== null) next.add(planTicket)
    }
    setPicks({ fingerprint: answer?.fingerprint ?? null, ticked: next })
  }

  const confirm = async (): Promise<void> => {
    if (busy || answer?.fingerprint == null || ticked.size === 0) return
    setBusy(true)
    const result = await applyDaySync(day, account.id, answer.fingerprint, [...ticked])
    setBusy(false)
    if (result.state === 'written') {
      onSynced()
      setFresh(null)
      setReads((count) => count + 1)
      setMessage(words.written(result.written.length))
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
          <SyncRows proposal={proposal} ticked={ticked} onToggle={toggle} currency={account.currency} />
          {proposal.rows.length > 0 && (
            <div className={styles.actions}>
              <Button variant="primary" size="sm" onClick={() => { void confirm() }} disabled={busy || ticked.size === 0}>
                {busy ? words.writing : words.write(ticked.size)}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
