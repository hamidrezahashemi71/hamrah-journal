import { useState } from 'react'

import type { Account } from '../../../shared/schemas/account.ts'
import type { TerminalSnapshot } from '../../../shared/schemas/terminal.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { updateAccount } from '../accounts/api.ts'
import { FILL_WORDS } from './locale/index.ts'
import styles from './FillFromTerminal.module.css'

/**
 * **The one-time question** (D-244): *"Link this journal account to Alpari 53080421?"*
 *
 * Asked **once, explicitly, and by name** — never a silent bind, and never a setup field he has to know
 * about before he starts. It is the first fill that asks, because that is the first moment the answer
 * matters and the first moment the app can state both halves of it.
 *
 * Declining writes nothing and leaves the account unbound, so the question comes back next time. That is
 * the correct behaviour rather than a gap: an account he has not linked is an account the fill cannot
 * check, and proceeding anyway is exactly what D-244 refuses.
 *
 * A failure to save says so and fills nothing. Binding and filling are two writes, and a fill against a
 * binding that did not persist would be a card checked against nothing.
 */
interface BindAccountProps {
  account: Account
  terminal: TerminalSnapshot['account']
  onBound: () => void
  /** Declining closes the panel and writes nothing. The question returns on the next fill. */
  onDecline: () => void
}

export function BindAccount({ account, terminal, onBound, onDecline }: BindAccountProps) {
  const words = useWords(FILL_WORDS).bind
  const errorText = useErrorText()
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)

  async function link(): Promise<void> {
    setFailed(null)
    setSaving(true)
    try {
      await updateAccount(account.id, { mt5_account_number: terminal.number })
      onBound()
    } catch (cause: unknown) {
      setFailed(errorText(cause, words.failed))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.bind}>
      <p className={styles.question}>{words.question(account.name, terminal.company, String(terminal.number))}</p>
      {failed !== null && (
        <p className={styles.error} role="alert">
          {failed}
        </p>
      )}
      <div className={styles.bindActions}>
        <Button variant="primary" size="sm" disabled={saving} onClick={() => void link()}>
          {words.confirm}
        </Button>
        <Button variant="secondary" size="sm" disabled={saving} onClick={onDecline}>
          {words.cancel}
        </Button>
      </div>
    </div>
  )
}
