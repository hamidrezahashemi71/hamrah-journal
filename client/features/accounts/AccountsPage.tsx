import { useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import { localDay } from '../../../shared/time.ts'
import { navigate } from '../../app/useRoute.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Money, Toolbar } from '../../design/index.ts'
import { BackupPanel } from '../backup/BackupPanel.tsx'
import { monthOf } from '../journal/month.ts'
import { AccountForm } from './AccountForm.tsx'
import { DeleteAccountDialog } from './DeleteAccountDialog.tsx'
import { createAccount, listAccounts, updateAccount, type AccountInput } from './api.ts'
import styles from './AccountsPage.module.css'

/**
 * Which panel is open. One value, so two panels can never both be open.
 *
 * The discriminant is `mode`, not `kind`: in this codebase `kind` means *card kind*, and the
 * lint rule that guards the registry rightly objects to the word being borrowed for anything
 * else. Keeping the vocabulary narrow is the point.
 */
type Panel = { mode: 'none' } | { mode: 'create' } | { mode: 'edit'; account: Account }

export function AccountsPage() {
  const accounts = useResource(listAccounts, [])
  const [panel, setPanel] = useState<Panel>({ mode: 'none' })
  const [deleting, setDeleting] = useState<Account | null>(null)

  async function handleCreate(input: AccountInput): Promise<void> {
    const created = await createAccount(input)
    setPanel({ mode: 'none' })
    // Straight into the new account's current month — the next thing he wants is to write in it.
    navigate({ name: 'month', accountId: created.id, month: monthOf(localDay()), day: localDay() })
  }

  async function handleEdit(account: Account, input: AccountInput): Promise<void> {
    await updateAccount(account.id, input)
    setPanel({ mode: 'none' })
    accounts.reload()
  }

  return (
    <div className={styles.page}>
      <Toolbar title="Accounts">
        {/*
          Hidden while the empty state is showing, because that state has its own "Create an
          account" button and two of them would be one too many.

          It is deliberately NOT hidden when the list failed to load: gating this on
          `accounts.data !== null` meant a failed read left no way to create an account at all,
          only to retry the read — and creating one does not depend on having read the others.
        */}
        {panel.mode === 'none' && accounts.data?.length !== 0 && (
          <Button variant="primary" onClick={() => { setPanel({ mode: 'create' }) }}>
            New account
          </Button>
        )}
      </Toolbar>

      <div className={styles.body}>
        {accounts.loading && <p className={styles.muted}>Loading…</p>}

        {accounts.error !== null && (
          <p className={styles.error} role="alert">
            {accounts.error}{' '}
            <Button variant="ghost" size="sm" onClick={accounts.reload}>
              Try again
            </Button>
          </p>
        )}

        {/* An empty state says what to do next (UX rule 8), and puts the form right there
            rather than behind a button — there is exactly one thing to do here. */}
        {accounts.data?.length === 0 && panel.mode === 'none' && (
          <div className={styles.empty}>
            <h2 className={styles.emptyTitle}>Start with an account</h2>
            <p className={styles.muted}>
              A trading account holds the days you log against it. You can add more later.
            </p>
            <Button variant="primary" onClick={() => { setPanel({ mode: 'create' }) }}>
              Create an account
            </Button>
          </div>
        )}

        {panel.mode === 'create' && (
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>New account</h2>
            <AccountForm
              mode="create"
              onSubmit={handleCreate}
              onCancel={() => { setPanel({ mode: 'none' }) }}
            />
          </section>
        )}

        {panel.mode === 'edit' && (
          <section className={styles.panel}>
            {/* Same trap as the meta row below: on the heading the attribute resolved against the
                `E` of "Edit" and never saw the name. It belongs on the name. */}
            <h2 className={styles.panelTitle}>
              Edit <span dir="auto">{panel.account.name}</span>
            </h2>
            <AccountForm
              mode="edit"
              account={panel.account}
              onSubmit={(input) => handleEdit(panel.account, input)}
              onCancel={() => { setPanel({ mode: 'none' }) }}
            />
          </section>
        )}

        {accounts.data !== null && accounts.data.length > 0 && (
          <ul className={styles.list}>
            {accounts.data.map((account) => (
              <li key={account.id} className={styles.item}>
                <button
                  type="button"
                  className={styles.open}
                  onClick={() => {
                    navigate({
                      name: 'month',
                      accountId: account.id,
                      month: monthOf(localDay()),
                      day: localDay(),
                    })
                  }}
                >
                  <span className={styles.name} dir="auto">
                    {account.name}
                  </span>
                  {/*
                    `dir="auto"` on the *broker alone*, not on the row.

                    On the whole span it was inert: direction comes from the **first strong
                    directional character**, and that is the `D`/`L`/`P` of `DEMO`/`LIVE`/`PROP`,
                    so a Farsi broker name could never flip anything. Worse than missing, because a
                    grep for `dir=` counted it as done. The row stays left-to-right — it is mostly
                    Latin — and only the user's own text decides its own direction.
                  */}
                  <span className={styles.meta}>
                    {account.account_type} ·{' '}
                    <span dir="auto">{account.broker}</span> · opened {account.opened_on}
                  </span>
                </button>

                <span className={styles.balance}>
                  <Money minor={account.initial_balance_minor} currency={account.currency} />
                  <span className={styles.balanceLabel}>starting</span>
                </span>

                <span className={styles.rowActions}>
                  <Button size="sm" variant="ghost" onClick={() => { setPanel({ mode: 'edit', account }) }}>
                    Edit
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => { setDeleting(account) }}>
                    Delete
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}

        {/*
          Below the accounts, not above them: this screen is about the accounts, and a backup
          panel at the top would be the first thing read every time for something done once a
          week. It sits outside the `accounts.data` guard on purpose — a journal with no accounts
          can still hold a backup worth restoring, and that is exactly the situation after the
          mistake a restore exists to undo.
        */}
        <BackupPanel onRestored={accounts.reload} />
      </div>

      {deleting !== null && (
        <DeleteAccountDialog
          accountId={deleting.id}
          accountName={deleting.name}
          open
          onCancel={() => { setDeleting(null) }}
          onDeleted={() => {
            setDeleting(null)
            accounts.reload()
          }}
        />
      )}
    </div>
  )
}
