import { useCallback, useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import type { Completion } from '../../../shared/schemas/completion.ts'
import { statsFailureOf } from '../../../shared/stats-failure.ts'
import { localDay } from '../../../shared/time.ts'
import { readLastAccount } from '../../app/landing.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Field, Skeleton, TextInput, Toolbar } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { listAccounts } from '../accounts/api.ts'
import type statsEn from '../stats/locale/en.ts'
import { STATS_WORDS } from '../stats/locale/index.ts'
import { readCompletion } from './api.ts'
import { completionAccountOf } from './completionAccount.tsx'
import { COMPLETION_WORDS } from './locale/index.ts'
import { NoRSection } from './NoRRows.tsx'
import { PlayRows } from './PlayRows.tsx'
import styles from './Completion.module.css'

/**
 * **«تکمیل داده‌ها»** (PLAYS-1B item 1, his brief of 2026-11-13; D-996; `#/complete?account=:id&from&to`). One account —
 * the one the address names (an address naming none of his open accounts is said, with no cards: D-1171), else the
 * sidebar's — over a range of journal days: the link's from «آمار», else its whole
 * life to today, in «آمار»'s own two date boxes. Every trade and every plan of the range with no play, oldest first, one
 * press each (`PlayRows`), and how many remain. Everything on it is the server's read of the datasets; the page computes
 * nothing.
 */
export function CompletionPage({ accountId, from, to }: { readonly accountId: string | null; readonly from: string | null; readonly to: string | null }) {
  const accounts = useResource(listAccounts, [])
  const words = useWords(COMPLETION_WORDS)
  // An address naming none of his open accounts is said, never answered with another's cards (`completionAccountOf`, D-1171).
  const account = completionAccountOf(accounts.data, accountId, readLastAccount(() => window.localStorage))
  const named = account === 'unknown' ? null : account
  return (
    <div className={styles.page}>
      <Toolbar title={named === null ? words.title : `${words.title} — ${named.name}`} />
      <div className={styles.body}>
        {accounts.error !== null ? <p className={styles.error} role="alert">{words.accountsError(accounts.error)}</p>
          : account === 'unknown' ? <CompletionUnknownAccount />
          : account === null ? <Skeleton variant="sync-rows" label={words.title} />
          : <AccountCompletion key={`${account.id}|${from ?? ''}|${to ?? ''}`} account={account} linkedFrom={from} linkedTo={to} />}
      </div>
    </div>
  )
}

/** An address naming none of his open accounts (D-1171): «آمار»'s one quiet line and the way back — no range, no cards. */
export function CompletionUnknownAccount() {
  const range = useWords(STATS_WORDS)
  const common = useWords(COMMON_WORDS)
  return (
    <div className={styles.unknown} data-completion-unknown-account>
      <p className={styles.quiet}>{range.unknownAccount}</p>
      <Button variant="secondary" onClick={() => { window.location.hash = '#/accounts' }}>{common.backToAccounts}</Button>
    </div>
  )
}

function AccountCompletion({ account, linkedFrom, linkedTo }: { readonly account: Account; readonly linkedFrom: string | null; readonly linkedTo: string | null }) {
  const words = useWords(COMPLETION_WORDS)
  const range = useWords(STATS_WORDS)
  const [from, setFrom] = useState(linkedFrom ?? account.opened_on)
  const [to, setTo] = useState(linkedTo ?? localDay())
  const valid = from !== '' && to !== '' && from <= to
  const read = useResource((signal) => (valid ? readCompletion(account.id, from, to, signal) : Promise.resolve(null)), [account.id, from, to], { refetch: 'on-day-change' })
  // A row pressed leaves at once, before the read that drops it comes back (no second press on a card already settled).
  const [settled, setSettled] = useState<ReadonlySet<string>>(() => new Set())
  const onSettled = useCallback((cardId: string) => { setSettled((was) => new Set([...was, cardId])) }, [])
  return (
    <>
      <div className={styles.range} data-completion-range>
        <Field label={range.from}>{({ id }) => <TextInput id={id} type="date" dir="ltr" value={from} max={to} onChange={(event) => { setFrom(event.target.value) }} />}</Field>
        <Field label={range.to}>{({ id }) => <TextInput id={id} type="date" dir="ltr" value={to} min={from} onChange={(event) => { setTo(event.target.value) }} />}</Field>
      </div>
      {read.error !== null ? <p className={styles.error} role="alert">{words.loadError(failureText(range, read.error))}</p>
        : read.data === null ? <Skeleton variant="sync-rows" label={words.title} />
        : <CompletionBody completion={read.data} settled={settled} onSettled={onSettled} />}
    </>
  )
}

/** A failure the server named (`shared/stats-failure.ts`) in «آمار»'s own sentence for it; any other text as it came (D-981). */
function failureText(words: Pick<Words<typeof statsEn>, 'failure'>, error: string): string {
  const failure = statsFailureOf(error)
  return failure === null ? error : words.failure[failure]
}

/** **What remains, and the rows** — the read's rows less those pressed since it came; empty, what that means. */
export function CompletionBody({ completion, settled, onSettled }: {
  readonly completion: Completion
  readonly settled: ReadonlySet<string>
  readonly onSettled: (cardId: string) => void
}) {
  const words = useWords(COMPLETION_WORDS)
  const rows = completion.plays.filter((row) => !settled.has(row.card_id))
  return (
    <>
      <section className={styles.section} aria-label={words.remaining(rows.length)}>
        <p className={styles.count} data-completion-remaining={rows.length}>{words.remaining(rows.length)}</p>
        {rows.length === 0 ? <p className={styles.quiet} data-completion-empty>{words.empty}</p> : (
          <>
            <p className={styles.quiet}>{words.hint}</p>
            <PlayRows accountId={completion.account_id} currency={completion.currency} rows={rows} onSettled={onSettled} />
          </>
        )}
      </section>
      {/* PLAYS-1C: the range's closed trades with no R — each cause, and a risk typed afterwards (D-1002). */}
      <NoRSection completion={completion} />
    </>
  )
}
