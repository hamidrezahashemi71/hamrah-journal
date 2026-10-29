import { useState, type FormEvent } from 'react'

import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button, useToast } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { useAccountFields } from './AccountFields.tsx'
import type { AccountInput } from './api.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import styles from './AccountForm.module.css'

/**
 * **A new account** (on `#/accounts`). Its boxes are `AccountFields`', which Settings → «حساب» edits an account with
 * since UX-6B (D-820) — so the two never drift.
 *
 * **A failed save keeps the text on screen** (UX rule 4): the fields are state, nothing is cleared until the server has
 * accepted it, and the failure is a toast that stays until closed (D-818).
 */
interface AccountFormProps {
  onSubmit: (input: AccountInput) => Promise<void>
  onCancel?: () => void
}

export function AccountForm({ onSubmit, onCancel }: AccountFormProps) {
  const words = useWords(ACCOUNTS_WORDS).form
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const { fields, parse } = useAccountFields(undefined, 'first-box')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const parsed = parse()
    if (!parsed.ok) return
    setSaving(true)
    try {
      await onSubmit(parsed.input)
    } catch (cause: unknown) {
      // Nothing is cleared. Whatever was typed is still typed.
      say({ key: 'account-save', tone: 'error', text: errorText(cause, words.saveError) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
      {fields}
      <div className={styles.actions}>
        {onCancel !== undefined && (
          <Button variant="secondary" onClick={onCancel}>
            {common.cancel}
          </Button>
        )}
        <Button variant="primary" type="submit" disabled={saving}>
          {saving ? words.saving : words.create}
        </Button>
      </div>
    </form>
  )
}
