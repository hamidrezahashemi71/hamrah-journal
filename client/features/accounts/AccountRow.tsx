import type { ReactNode } from 'react'

import type { AccountWithBalance } from '../../../shared/schemas/account.ts'
import { localDay } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { navigate } from '../../app/useRoute.ts'
import { Money } from '../../design/index.ts'
import { JOURNAL_WORDS } from '../journal/locale/index.ts'
import { monthOf } from '../journal/month.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import styles from './AccountsPage.module.css'

/**
 * **One account's row** — on `#/accounts` and on `#/archived` (UX-1 item 4). Extracted when the archive took the page
 * past its length ceiling; each page hands it its own actions and its own line underneath (the reconcile line on the
 * list, the archive date on the archived page — an archived account shows no badge).
 *
 * A grid (UX-1 item 7): name, balance and actions on line one, `below` on its own full-width line, so nothing long
 * competes with the name for its column.
 */
interface AccountRowProps {
  account: AccountWithBalance
  actions: ReactNode
  below?: ReactNode
}

export function AccountRow({ account, actions, below }: AccountRowProps) {
  const words = useWords(ACCOUNTS_WORDS)
  const journal = useWords(JOURNAL_WORDS)

  return (
    <li className={styles.item} data-account-row={account.id}>
      <button
        type="button"
        className={styles.open}
        onClick={() => {
          navigate({ name: 'month', accountId: account.id, month: monthOf(localDay()), day: localDay() })
        }}
      >
        {/* One line, never broken mid-token: the full name is the title on hover and the button's name on focus (UX-1 item 7). */}
        <span className={styles.name} dir="auto" title={account.name} data-account-name>
          {account.name}
        </span>
        {/*
          `dir="auto"` on the *broker alone*, not on the row.

          On the whole span it was inert: direction comes from the **first strong
          directional character**, and that is the `D`/`L`/`P` of `DEMO`/`LIVE`/`PROP`,
          so a Farsi broker name could never flip anything. Worse than missing, because a
          grep for `dir=` counted it as done. Only the user's own text decides its own
          direction; the type and the date are isolated by the locale (12b-3).
        */}
        <span className={styles.meta}>
          {words.row.meta(account.account_type, <span dir="auto">{account.broker}</span>, account.opened_on)}
        </span>
      </button>

      {/*
        The balance now first — what the day view and the month header show, from the server's one balance
        path (23B-1d) — and the starting balance under it, as the secondary line it is. Labelled with the
        header's own approved word, so no new copy was needed.
      */}
      <span className={styles.balance}>
        <span aria-label={journal.header.balance} title={journal.header.balance} data-account-balance>
          <Money minor={account.balance_minor} currency={account.currency} />
        </span>
        <span className={styles.balanceLabel} data-account-starting>
          {words.row.starting} <Money minor={account.initial_balance_minor} currency={account.currency} />
        </span>
      </span>

      <span className={styles.rowActions}>{actions}</span>

      {/*
        Its own full-width line under the row (UX-1 item 7): a long «تطبیق ممکن نیست · …» used to sit in the balance
        column and squeeze the name into four lines.
      */}
      {below !== undefined && below !== false && (
        <div className={styles.reconcile} data-account-reconcile>
          {below}
        </div>
      )}
    </li>
  )
}
