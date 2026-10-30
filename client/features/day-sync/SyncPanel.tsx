import { useState, type KeyboardEvent, type ReactNode } from 'react'

import type { SyncChoice } from '../../../shared/day-sync/proposal.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { DaySyncAnswer } from '../../../server/http/day-sync.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Skeleton } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { TERMINAL_WORDS } from '../terminal/locale/index.ts'
import { applyDaySync, applyMissingSync, readDaySync, readMissingSync, type ApplyResult, type Choices } from './api.ts'
import { offersNothing, useAutoClose } from './autoClose.ts'
import { choose, defaultPicks, notAddsOf, picked, type Picks } from './picks.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import { SyncBinding } from './SyncBinding.tsx'
import { SyncRows } from './SyncRows.tsx'
import { SyncStops } from './SyncStops.tsx'
import { formatOffset } from '../clock-notice/offset.ts'
import { NoInstrumentLine, useNoInstrument } from '../terminal/checklist/NoInstrument.tsx'
import { useConfirmedToast } from '../terminal/checklist/useConfirmedToast.ts'
import styles from './SyncDay.module.css'

/**
 * **The preview and its one confirm** (day 23A-2; shared since 23B-2) — the day sync's, and "sync what's missing"'s.
 *
 * The terminal proposes, he decides: the panel reads on open and on "Read again" (never on a timer), shows every
 * write it would make with a choice he can change — write, skip, or link to a card he typed (23B-1) — and one confirm
 * writes them in one transaction. The server re-reads and recomputes before writing, and refuses a confirm made
 * against a preview that is no longer true — answering with the new preview, which this panel then shows.
 *
 * A preview that offers nothing closes by itself after ten seconds, unless he touches the panel (UX-5, `autoClose.ts`).
 *
 * `over` is the explicit variant (rule 12): **`day`** acts on the tab alone (§2); **`every-day`** on every day since the
 * account opened, each row written on its own day, which is why each row then names its day.
 */
export type SyncOver = { readonly over: 'day'; readonly day: string } | { readonly over: 'every-day' }

interface SyncPanelProps {
  account: Account
  scope: SyncOver
  /** Cards were written — or a symbol defined: whatever shows them re-reads. */
  onSynced: () => void
  /** The account was linked to the terminal's login from this panel: whatever holds the account re-reads it. */
  onBound: () => void
  onClose: () => void
}

/** What he has chosen, for one preview: a new fingerprint starts again from the preview's own defaults. */
interface PicksFor {
  readonly fingerprint: string | null
  readonly picks: Picks
  /** The rows he said were taken from the `#plan` he typed beside them (D-326). Empty by default. */
  readonly withPlan: ReadonlySet<string>
  /** The add rows he said are not adds (5L-B2). Empty by default: the deals' own answer stands until he says otherwise. */
  readonly notAdds: ReadonlySet<string>
  /** The one tick for the plans the broker's order state closes (23B-5) — on by default: each is MetaTrader's own fact. */
  readonly closeAll: boolean
  /** The one tick for the stops of the trades already written (23C-2) — on by default: blank fields only, MetaTrader's own. */
  readonly stopAll: boolean
}

function readFor(scope: SyncOver, accountId: string, signal: AbortSignal): Promise<DaySyncAnswer> {
  return scope.over === 'day' ? readDaySync(scope.day, accountId, signal) : readMissingSync(accountId, signal)
}

function applyFor(scope: SyncOver, accountId: string, fingerprint: string, choices: Choices): Promise<ApplyResult> {
  return scope.over === 'day' ? applyDaySync(scope.day, accountId, fingerprint, choices) : applyMissingSync(accountId, fingerprint, choices)
}

export function SyncPanel({ account, scope, onSynced, onBound, onClose }: SyncPanelProps) {
  const words = useWords(DAY_SYNC_WORDS)
  const noInstrument = useNoInstrument()
  const terminal = useWords(TERMINAL_WORDS)
  const common = useWords(COMMON_WORDS)
  const [reads, setReads] = useState(0)
  const key = scope.over === 'day' ? scope.day : scope.over
  const read = useResource((signal) => readFor(scope, account.id, signal), [key, account.id, reads])
  useConfirmedToast(read.data) // TERM-1: a proving deal of this read confirmed its symbol by itself
  /** A 409's new preview, shown in place of the read until he reads again. */
  const [fresh, setFresh] = useState<DaySyncAnswer | null>(null)
  const [chosen, setChosen] = useState<PicksFor>({ fingerprint: null, picks: new Map(), withPlan: new Set(), notAdds: new Set(), closeAll: true, stopAll: true })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<ReactNode>(null)

  const answer = fresh ?? read.data
  const proposal = answer?.proposal ?? null
  const rows = proposal?.ok === true ? proposal.rows : []
  const current = chosen.fingerprint === answer?.fingerprint
  const picks: Picks = current ? chosen.picks : defaultPicks(rows)
  const withPlan: ReadonlySet<string> = current ? chosen.withPlan : new Set()
  const notAdds: ReadonlySet<string> = current ? chosen.notAdds : new Set()
  const closeAll = current ? chosen.closeAll : true
  const { ticked, linked, with_plan } = picked(rows, picks, withPlan)
  const not_adds = notAddsOf(rows, picks, notAdds)
  const closed = closeAll && proposal?.ok === true ? proposal.closures.map((row) => row.ticket) : []
  const stopAll = current ? chosen.stopAll : true
  const stopped = stopAll && proposal?.ok === true ? proposal.stops.map((row) => row.ticket) : []
  const count = ticked.length + linked.length + closed.length + stopped.length
  const title = scope.over === 'day' ? words.title : words.missingTitle
  // Nothing to write, nothing to answer, nothing in flight: the panel goes by itself unless he touches it (UX-5, B1).
  const touched = useAutoClose(!read.loading && read.error === null && !busy && offersNothing(answer), onClose)

  const reload = (): void => {
    setFresh(null)
    setMessage(null)
    setReads((count) => count + 1)
  }

  /** The account was just linked (D-244): read again, so the panel becomes the preview — or says what still stops it. */
  const bound = (terminalNumber: string): void => {
    onBound()
    reload()
    setMessage(words.bind.done(terminalNumber))
  }

  /** A symbol was just defined for this account (INSTR-1): whatever lists its definitions re-reads, and so does the preview. */
  const defined = (symbol: string): void => {
    onSynced()
    reload()
    setMessage(terminal.define.done(symbol))
  }

  /** A trade recorded from a plan row of this sync travels with it (`picks.ts`; the server refuses the pair too). */
  const choosing = (change: Partial<PicksFor>): void => {
    setChosen({ fingerprint: answer?.fingerprint ?? null, picks, withPlan, notAdds, closeAll, stopAll, ...change })
  }
  const toggled = (set: ReadonlySet<string>, ticket: string, on: boolean): Set<string> => {
    const next = new Set(set)
    if (on) next.add(ticket)
    else next.delete(ticket)
    return next
  }
  const onChoose = (ticket: string, choice: SyncChoice): void => { choosing({ picks: choose(rows, picks, ticket, choice) }) }
  const onPlan = (ticket: string, on: boolean): void => { choosing({ withPlan: toggled(withPlan, ticket, on) }) }
  /** The tick says "an add"; taking it off says it is not one. */
  const onAdd = (ticket: string, isAdd: boolean): void => { choosing({ notAdds: toggled(notAdds, ticket, !isAdd) }) }
  const onCloseAll = (on: boolean): void => { choosing({ closeAll: on }) }
  const onStopAll = (on: boolean): void => { choosing({ stopAll: on }) }

  const confirm = async (): Promise<void> => {
    if (busy || answer?.fingerprint == null || count === 0) return
    setBusy(true)
    const result = await applyFor(scope, account.id, answer.fingerprint, { ticked, linked, with_plan, closed, stopped, not_adds })
    setBusy(false)
    if (result.state === 'written') {
      onSynced()
      setFresh(null)
      setReads((count) => count + 1)
      const cards = linked.length === 0 ? words.written(ticked.length) : words.writtenAndLinked(ticked.length, linked.length)
      const groups = [closed.length === 0 ? '' : words.closed(closed.length), stopped.length === 0 ? '' : words.stopped(stopped.length)].filter((text) => text !== '')
      setMessage(groups.length === 0 ? cards : [...(ticked.length + linked.length === 0 ? [] : [cards]), ...groups].join(' '))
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
    <section className={styles.panel} aria-label={title} data-day-sync-panel={scope.over} onKeyDown={(event) => { touched(); onKeyDown(event) }} onPointerDown={touched} onPointerMove={touched} onWheel={touched}>
      <header className={styles.head}>
        <h3 className={styles.title}>{title}</h3>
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
        <Skeleton variant="sync-rows" label={words.reading} />
      ) : answer.reading.state === 'absent' ? (
        <p className={styles.muted} role="status">{terminal.absent[answer.reading.reason]}</p>
      ) : answer.reading.state === 'unreadable' || answer.reading.state === 'refused' ? (
        <p className={styles.error} role="alert">
          {terminal.unreadable} <bdi dir="ltr">{answer.reading.detail}</bdi>
        </p>
      ) : proposal === null ? null : !proposal.ok ? (
        proposal.refusal.reason === 'binding' ? (
          <SyncBinding account={account} login={answer.reading.account} binding={proposal.refusal.binding} onBound={bound} onDecline={onClose} />
        ) : proposal.refusal.clock === 'no-quote' && noInstrument ? (
          <NoInstrumentLine place="sync" /> // TERM-1 item 4: no symbol to sample the clock from — its cause, said once
        ) : (
          // A closed market is the one cause that resolves by itself, so only it is told to wait for the open (D-442).
          <p className={styles.error} role="alert" data-sync-clock-refused={proposal.refusal.clock}>
            {proposal.refusal.clock === 'quote-not-advancing' ? words.clockRefused : words.clockUnreliable(proposal.refusal.detail)}
          </p>
        )
      ) : (
        <>
          {proposal.clock_from !== null && (
            <p className={styles.note} role="status" data-sync-clock-from>
              {words.clockFrom(proposal.clock_from.broker_day, formatOffset(proposal.clock_from.offset_minutes))}
            </p>
          )}
          <SyncRows
            proposal={proposal} over={scope.over} picks={picks} onChoose={onChoose} withPlan={withPlan} onPlan={onPlan} notAdds={notAdds} onAdd={onAdd} closeAll={closeAll} onCloseAll={onCloseAll} onDefined={defined}
            currency={account.currency}
          />
          <SyncStops stops={proposal.stops} clockFrom={proposal.clock_from} checked={stopAll} onCheck={onStopAll} />
          {proposal.rows.length + proposal.closures.length + proposal.stops.length > 0 && (
            <div className={styles.actions}>
              <Button variant="primary" size="sm" onClick={() => { void confirm() }} disabled={busy || count === 0}>
                {busy ? words.writing : ticked.length + linked.length === 0 ? (closed.length === 0 && stopped.length > 0 ? words.stopsOnly(stopped.length) : words.closeOnly(closed.length)) : linked.length === 0 ? words.write(ticked.length) : words.confirm(ticked.length, linked.length)}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
