import { useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import type { Binding } from '../../../shared/terminal-fill.ts'
import type { TerminalLogin } from '../../../server/http/day-sync.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { updateAccount } from '../accounts/api.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import styles from './SyncDay.module.css'

/**
 * **The one-time question** (D-244): *"Link this journal account to Alpari 53080421?"* — in the sync panel since
 * SYNC-1 (D-442), where the sync's refusal of an unlinked account used to send him to the fill panel to be asked.
 *
 * Asked **once, explicitly, and by name** — never a silent bind, and never a setup field he has to know about before
 * he starts (the account form's typed login is the other way, not the first one). The sync is the first moment the
 * answer matters and the first moment the app can state both halves of it.
 *
 * Declining writes nothing and leaves the account unlinked, so the question comes back next time. A failure to save
 * says so, in the server's own sentence when it has one — a login another account holds is named with that account
 * (D-256) — and nothing is synced: the panel only becomes the preview by reading again, against what was really stored.
 *
 * **An account linked to another login is told, not asked**: both numbers, and the account form as the deliberate way
 * out. Overwriting a link from here would be the silent re-bind D-244 refuses.
 */
interface SyncBindingProps {
  account: Account
  /** The login the terminal is on, read beside the deals this panel would sync. */
  login: TerminalLogin
  binding: Exclude<Binding, 'matching'>
  /** The link was written, to this login: the panel reads again, and whatever shows the account re-reads it. */
  onBound: (terminalNumber: string) => void
  /** Declining closes the panel and writes nothing. */
  onDecline: () => void
}

export function SyncBinding({ account, login, binding, onBound, onDecline }: SyncBindingProps) {
  const words = useWords(DAY_SYNC_WORDS)
  const errorText = useErrorText()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)

  if (binding === 'mismatched') {
    return (
      <p className={styles.error} role="alert">
        {words.accountMismatch(String(account.mt5_account_number), String(login.number))}
      </p>
    )
  }

  async function link(): Promise<void> {
    // Only ever empty → the login asked about: the server's PATCH may overwrite a link (the form's escape hatch), this may not.
    if (account.mt5_account_number !== null) return
    setFailed(null)
    setSaving(true)
    try {
      await updateAccount(account.id, { mt5_account_number: login.number })
      onBound(String(login.number))
    } catch (cause: unknown) {
      setFailed(errorText(cause, words.bind.failed))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.bind}>
      <p className={styles.question} data-sync-bind>{words.bind.question(account.name, login.company, String(login.number))}</p>
      {failed !== null && <p className={styles.error} role="alert">{failed}</p>}
      <div className={styles.bindActions}>
        <Button variant="primary" size="sm" disabled={saving} onClick={() => void link()}>{words.bind.confirm}</Button>
        <Button variant="secondary" size="sm" disabled={saving} onClick={onDecline}>{words.bind.cancel}</Button>
      </div>
    </div>
  )
}
