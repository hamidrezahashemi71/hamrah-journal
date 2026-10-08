import { useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import { localDay } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { navigate } from '../../app/useRoute.ts'
import { useResource } from '../../app/useResource.ts'
import { Button, Money, Toolbar } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { BackupPanel } from '../backup/BackupPanel.tsx'
import { JOURNAL_WORDS } from '../journal/locale/index.ts'
import { monthOf } from '../journal/month.ts'
import { AccountReconcile } from '../reconcile/AccountReconcile.tsx'
import { AccountForm } from './AccountForm.tsx'
import { DeleteAccountDialog } from './DeleteAccountDialog.tsx'
import { openingBalanceWarning, type OpeningBalanceWarning as OpeningBalanceWarningFacts } from '../../../shared/reconcile/opening-balance-cards.ts'
import { createAccount, listAccounts, readOpeningBalanceCards, updateAccount, type AccountInput } from './api.ts'
import { OpeningBalanceWarning } from './opening-balance/OpeningBalanceWarning.tsx'
import { ACCOUNTS_WORDS } from './locale/index.ts'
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
  const [pending, setPending] = useState<{ account: Account; input: AccountInput; warning: OpeningBalanceWarningFacts } | null>(null)
  const [saving, setSaving] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null })
  const words = useWords(ACCOUNTS_WORDS)
  const common = useWords(COMMON_WORDS)
  const journal = useWords(JOURNAL_WORDS)

  async function handleCreate(input: AccountInput): Promise<void> {
    const created = await createAccount(input)
    setPanel({ mode: 'none' })
    // Straight into the new account's current month — the next thing he wants is to write in it.
    navigate({ name: 'month', accountId: created.id, month: monthOf(localDay()), day: localDay() })
  }

  /**
   * **A changed initial balance waits for his answer when `#balance` cards precede the first trade** (D-357 (1), 23B-5,
   * D-361): the warning names them and their sum. The form stays open behind it, so "Back" loses nothing he typed.
   */
  async function handleEdit(account: Account, input: AccountInput): Promise<void> {
    if (input.initial_balance_minor !== account.initial_balance_minor) {
      const warning = openingBalanceWarning(await readOpeningBalanceCards(account.id), account.initial_balance_minor, input.initial_balance_minor)
      if (warning !== null) {
        setPending({ account, input, warning })
        return
      }
    }
    await saveEdit(account, input)
  }

  async function saveEdit(account: Account, input: AccountInput): Promise<void> {
    await updateAccount(account.id, input)
    setPending(null)
    setPanel({ mode: 'none' })
    accounts.reload()
  }

  return (
    <div className={styles.page}>
      <Toolbar title={words.title}>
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
        {panel.mode === 'none' && accounts.data?.length !== 0 && (
          <Button variant="primary" onClick={() => { setPanel({ mode: 'create' }) }}>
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
        {accounts.data?.length === 0 && panel.mode === 'none' && (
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
            <h2 className={styles.panelTitle}>{words.editTitle(<span dir="auto">{panel.account.name}</span>)}</h2>
            <AccountForm
              mode="edit"
              account={panel.account}
              onSubmit={(input) => handleEdit(panel.account, input)}
              onCancel={() => { setPending(null); setPanel({ mode: 'none' }) }}
            />
            {pending !== null && (
              <OpeningBalanceWarning
                warning={pending.warning}
                currency={pending.account.currency}
                busy={saving.busy}
                error={saving.error}
                onSave={() => {
                  setSaving({ busy: true, error: null })
                  saveEdit(pending.account, pending.input).then(
                    () => { setSaving({ busy: false, error: null }) },
                    (cause: unknown) => { setSaving({ busy: false, error: cause instanceof Error ? cause.message : String(cause) }) },
                  )
                }}
                onBack={() => { setPending(null) }}
              />
            )}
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
                  {account.mt5_account_number !== null && <AccountReconcile account={account} onSynced={accounts.reload} />}
                </span>

                <span className={styles.rowActions}>
                  <Button size="sm" variant="ghost" onClick={() => { setPanel({ mode: 'edit', account }) }}>
                    {words.row.edit}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => { setDeleting(account) }}>
                    {words.row.delete}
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
