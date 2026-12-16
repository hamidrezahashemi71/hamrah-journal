import { useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import { localDay } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { routeToHash } from '../../app/routes.ts'
import { navigate } from '../../app/useRoute.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, IconButton, Toolbar } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { monthOf } from '../journal/month.ts'
import { AccountReconcile } from '../reconcile/AccountReconcile.tsx'
import { AccountForm } from './AccountForm.tsx'
import { AccountRow } from './AccountRow.tsx'
import { ArchiveAccountDialog } from './ArchiveAccountDialog.tsx'
import { DeleteAccountDialog } from './DeleteAccountDialog.tsx'
import { createAccount, listAccounts, type AccountInput } from './api.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import styles from './AccountsPage.module.css'

/**
 * Which panel is open. One value, so two panels can never both be open.
 *
 * The discriminant is `mode`, not `kind`: in this codebase `kind` means *card kind*, and the
 * lint rule that guards the registry rightly objects to the word being borrowed for anything
 * else. Keeping the vocabulary narrow is the point.
 */
type Panel = { mode: 'none' } | { mode: 'create' }

/**
 * **The accounts, and nothing else** (UX-3 item 4, D-437): the archived accounts and the backups each have their own
 * page and their own sidebar item, so this screen no longer repeats either underneath the list.
 *
 * **An account is edited in Settings → «حساب»** since UX-6B (owner's ruling 2026-10-29, D-820): its facts, its
 * thresholds and the guard's rules, beside its day and prop rules — one place for everything that is his rule. A row's
 * pencil goes there; creating, archiving and deleting stay here.
 */
export function AccountsPage() {
  const accounts = useResource(listAccounts, [])
  const [panel, setPanel] = useState<Panel>({ mode: 'none' })
  const [deleting, setDeleting] = useState<Account | null>(null)
  const [archiving, setArchiving] = useState<Account | null>(null)
  const words = useWords(ACCOUNTS_WORDS)
  const common = useWords(COMMON_WORDS)
  /**
   * The list leaves out what he archived (UX-1 item 4, D-366) — the account and everything in it are still there, on
   * `#/archived`. Everything below that reads "the accounts" reads this.
   */
  const listed = accounts.data?.filter((account) => account.archived_at === null) ?? null

  async function handleCreate(input: AccountInput): Promise<void> {
    const created = await createAccount(input)
    setPanel({ mode: 'none' })
    // Straight into the new account's current month — the next thing he wants is to write in it.
    navigate({ name: 'month', accountId: created.id, month: monthOf(localDay()), day: localDay() })
  }

  return (
    <div className={styles.page}>
      <Toolbar title={words.title} narrow="two-rows">
        {/*
          The language control is no longer here: 13b moved it into every toolbar beside the theme, as one
          pair of app preferences (`app/Preferences.tsx`). Two controls for one setting would be a second
          source of truth, which is D-003's argument applied to the interface.
        */}
        {/*
          Hidden while the empty state is showing, because that state has its own "Create an
          account" button and two of them would be one too many.

          It is deliberately NOT hidden when the list failed to load: gating this on
          `accounts.data !== null` meant a failed read left no way to create an account at all,
          only to retry the read — and creating one does not depend on having read the others.
        */}
        {/*
          The way to the archived accounts (UX-11 item 25, D-1069) — the sidebar's item until then. Always shown, even
          with none archived: that page says so and what to do, and a hidden icon would hide the way in exactly when
          he first looks for it.
        */}
        <IconButton href={routeToHash({ name: 'archived' })} icon="archive" label={words.archived.title} data-archived-link />
        {panel.mode === 'none' && listed?.length !== 0 && (
          <Button variant="primary" data-account-new onClick={() => { setPanel({ mode: 'create' }) }}>
            {words.new}
          </Button>
        )}
      </Toolbar>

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

        {/* An empty state says what to do next (UX rule 8), and puts the form right there
            rather than behind a button — there is exactly one thing to do here. */}
        {listed?.length === 0 && panel.mode === 'none' && (
          <div className={styles.empty}>
            <h2 className={styles.emptyTitle}>{words.empty.title}</h2>
            <p className={styles.muted}>{words.empty.body}</p>
            <Button variant="primary" onClick={() => { setPanel({ mode: 'create' }) }}>
              {words.empty.create}
            </Button>
          </div>
        )}

        {panel.mode === 'create' && (
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>{words.new}</h2>
            <AccountForm
              onSubmit={handleCreate}
              onCancel={() => { setPanel({ mode: 'none' }) }}
            />
          </section>
        )}

        {listed !== null && listed.length > 0 && (
          <ul className={styles.list}>
            {listed.map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                actions={
                  <>
                    <IconButton icon="edit" label={words.row.edit} data-account-edit onClick={() => { navigate({ name: 'settings', category: 'account', accountId: account.id }) }} />
                    {/* Reversible, and asked about all the same since UX-3 (D-439): it moves to `#/archived`, whole. */}
                    <Button size="sm" variant="ghost" data-archive-account onClick={() => { setArchiving(account) }}>
                      {words.row.archive}
                    </Button>
                    <IconButton icon="delete" tone="danger" label={words.row.delete} onClick={() => { setDeleting(account) }} />
                  </>
                }
                below={account.mt5_account_number !== null && <AccountReconcile account={account} onSynced={accounts.reload} />}
              />
            ))}
          </ul>
        )}

      </div>

      {archiving !== null && (
        <ArchiveAccountDialog
          accountId={archiving.id}
          accountName={archiving.name}
          onCancel={() => { setArchiving(null) }}
          onArchived={() => {
            setArchiving(null)
            accounts.reload()
          }}
        />
      )}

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
