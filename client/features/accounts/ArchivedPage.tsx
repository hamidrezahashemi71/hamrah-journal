import { useState } from 'react'

import type { AccountWithBalance } from '../../../shared/schemas/account.ts'
import { localDay } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { navigate } from '../../app/useRoute.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Toolbar } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { monthOf } from '../journal/month.ts'
import { AccountRow } from './AccountRow.tsx'
import { listAccounts, unarchiveAccount } from './api.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import styles from './AccountsPage.module.css'

/**
 * **The accounts he archived** (UX-1 item 4, D-366) — `#/archived`. Each keeps everything; this is where it is shown,
 * opened, and put back on the list. **No reconcile badge** (an archived account is put away — the old Alpari, whose
 * broker closed it, would only ever say "cannot reconcile") and **no delete** (`scope-warden`: deleting stays on the
 * accounts screen, one confirmed path, after putting it back).
 */
export function ArchivedPage() {
  const accounts = useResource(listAccounts, [])
  const words = useWords(ACCOUNTS_WORDS)
  const common = useWords(COMMON_WORDS)
  const [error, setError] = useState<string | null>(null)
  const archived = accounts.data?.filter((account) => account.archived_at !== null) ?? null

  async function restore(account: AccountWithBalance): Promise<void> {
    setError(null)
    try {
      await unarchiveAccount(account.id)
      accounts.reload()
    } catch {
      setError(words.archived.restoreError)
    }
  }

  return (
    <div className={styles.page}>
      <Toolbar title={words.archived.title} />
      <div className={styles.body}>
        {accounts.loading && <p className={styles.muted}>{common.loading}</p>}
        {accounts.error !== null && (
          <p className={styles.error} role="alert">
            {accounts.error}{' '}
            <Button variant="ghost" size="sm" onClick={accounts.reload}>
              {common.tryAgain}
            </Button>
          </p>
        )}
        {error !== null && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        {/* An empty state says what to do next (UX rule 8). */}
        {archived?.length === 0 && <p className={styles.muted}>{words.archived.empty}</p>}

        {archived !== null && archived.length > 0 && (
          <>
            <p className={styles.muted}>{words.archived.note}</p>
            <ul className={styles.list} data-archived-list>
              {archived.map((account) => (
                <AccountRow
                  key={account.id}
                  account={account}
                  actions={
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => { navigate({ name: 'month', accountId: account.id, month: monthOf(localDay()), day: localDay() }) }}
                      >
                        {words.archived.open}
                      </Button>
                      <Button size="sm" variant="secondary" data-unarchive-account onClick={() => { void restore(account) }}>
                        {words.archived.restore}
                      </Button>
                    </>
                  }
                  below={<span className={styles.balanceLabel}>{words.archived.on((account.archived_at ?? '').slice(0, 10))}</span>}
                />
              ))}
            </ul>
          </>
        )}

        <Button variant="ghost" size="sm" onClick={() => { navigate({ name: 'accounts' }) }}>
          {common.backToAccounts}
        </Button>
      </div>
    </div>
  )
}
