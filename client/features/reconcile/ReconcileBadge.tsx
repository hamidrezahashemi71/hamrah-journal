import { useState, type ReactNode } from 'react'

import { formatMinor } from '../../../shared/money.ts'
import type { Reconciliation, Unavailable } from '../../../shared/reconcile/reconcile.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Resource } from '../../app/useResource.ts'
import { Button, Dialog } from '../../design/index.ts'
import { AccountRules, useBalanceVeil, VeilEye } from '../day-rules/index.ts'
import { VEIL } from '../day-rules/veil.ts'
import { SyncPanel } from '../day-sync/SyncPanel.tsx'
import { RECONCILE_WORDS } from './locale/index.ts'
import { ReconcileCauses, signedAmount } from './ReconcileCauses.tsx'
import styles from './Reconcile.module.css'

/**
 * **The reconciliation badge** (day 23B-2) — beside the account's balance, on the day view and on `#/accounts`.
 *
 * ✅ when the journal's derived balance equals MetaTrader's BALANCE to the cent; ⚠ with the exact difference
 * otherwise, beside a "sync what's missing" action that opens the causes and the all-days preview; "cannot reconcile"
 * when MetaTrader cannot be read or is on another login — never a ✅ it did not measure. An account bound to no login
 * shows nothing, and so does a badge that has not had its first answer yet.
 *
 * It reads nothing itself: the page owns the read and re-reads it on load and after every card write.
 */
interface ReconcileBadgeProps {
  reconciliation: Resource<Reconciliation>
  account: Account
  /** Cards were written by "sync what's missing": the page re-reads, the badge with it. */
  onSynced: () => void
}

export function ReconcileBadge({ reconciliation, account, onSynced }: ReconcileBadgeProps) {
  const words = useWords(RECONCILE_WORDS)
  const [open, setOpen] = useState(false)
  const answer = reconciliation.data
  if (answer === null) return null

  if (answer.state === 'reconciled') {
    return <span className={`${styles.oneLine} ${styles.reconciled}`} ref={(element) => { titleFromText(element) }} role="status" data-reconcile="reconciled">{words.reconciled}</span>
  }
  if (answer.state === 'unavailable') {
    const why = unavailableText(answer.unavailable, words.unavailable)
    return why === null ? null : (
      <span className={`${styles.oneLine} ${styles.unavailable}`} ref={(element) => { titleFromText(element) }} role="status" data-reconcile="unavailable">
        {words.cannot} · {why}
      </span>
    )
  }

  return (
    <span className={styles.differs}>
      <span className={styles.oneLine} ref={(element) => { titleFromText(element) }} role="status" data-reconcile="differs" data-reconcile-difference={answer.difference_minor}>
        {words.differs(signedAmount(answer.difference_minor, account.currency))}
      </span>
      <Button variant="ghost" size="sm" data-sync-missing onClick={() => { setOpen(true) }}>{words.syncMissing}</Button>
      <Dialog open={open} title={words.title} onClose={() => { setOpen(false) }}>
        {/* Its account's rules are read while it is open alone: the dialog keeps its children while closed (D-1144). */}
        {open && <AccountRules accountId={account.id}><Figures account={account} journalMinor={answer.journal_minor} mt5Minor={answer.mt5_minor} /></AccountRules>}
        <ReconcileCauses differs={answer} currency={account.currency} />
        {/* `onBound` is the page's re-read too: a difference is only shown for a linked account, so nothing is linked from here. */}
        <SyncPanel account={account} scope={{ over: 'every-day' }} onSynced={onSynced} onBound={onSynced} onClose={() => { setOpen(false) }} />
      </Dialog>
    </span>
  )
}

/**
 * **The two balances it compares** — the balance itself, «••••» while THIS account's is hidden (G8, D-667), with this
 * account's eye beside them (D-1144): inside `AccountRules`, so on `#/accounts` it is the reconciled account's own
 * rules, not the last account's he was on. The difference stays: it says what is missing from the journal, not where
 * the account stands.
 */
function Figures({ account, journalMinor, mt5Minor }: { account: Account; journalMinor: number; mt5Minor: number }) {
  const words = useWords(RECONCILE_WORDS)
  const veiled = useBalanceVeil(account.id).veiled()
  const money = (minor: number): string => (veiled ? VEIL : `${formatMinor(minor)} ${account.currency}`)
  return <p className={styles.note} data-reconcile-figures>{words.figures(money(journalMinor), money(mt5Minor))} <VeilEye accountId={account.id} /></p>
}

/**
 * **The badge's whole sentence as its tooltip** (BUG-2 leftover, STOP-HIST-1 item 6): it is one line inside the balance
 * tile and cut with an ellipsis when the tile is narrow, so the text it cut is a hover away. Read off what was rendered,
 * so the tooltip cannot say something the badge does not — an inline ref, so it is read again on every render.
 */
function titleFromText(element: HTMLElement | null): void {
  if (element !== null) element.title = element.textContent
}

/** What to say for each way the balance could not be read — or nothing, for an account bound to no login. */
function unavailableText(
  unavailable: Unavailable,
  words: { connector: string; terminal: string; unreadable: string; mismatched: (login: string) => ReactNode },
): ReactNode {
  if (unavailable.reason === 'binding') {
    return unavailable.binding === 'unbound' ? null : words.mismatched(String(unavailable.terminal_login))
  }
  return words[unavailable.reason]
}
