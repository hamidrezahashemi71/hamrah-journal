import { useState, type FormEvent } from 'react'

import { formatMinorForInput, parseMoneyToMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import { localDay } from '../../../shared/time.ts'
import { Button, Field, Select, TextInput } from '../../design/index.ts'
import type { AccountInput } from './api.ts'
import { parseThresholds, ThresholdFields, type ThresholdTexts } from './ThresholdFields.tsx'
import styles from './AccountForm.module.css'

/**
 * One form for both creating and editing (rule 12: a `mode` variant, never a second component
 * that drifts from the first).
 *
 * Two things it is careful about:
 *
 * 1. **Money never becomes a float.** The balance field is text, and it goes through
 *    `parseMoneyToMinor` — the same parser the tests cover at the `.005` boundary — so what
 *    leaves this form is an integer number of minor units.
 * 2. **A failed save keeps the text on screen** (UX rule 4). The fields are state, the error is
 *    displayed beside them, and nothing is cleared until the server has actually accepted it.
 */
interface AccountFormProps {
  mode: 'create' | 'edit'
  account?: Account
  onSubmit: (input: AccountInput) => Promise<void>
  onCancel?: () => void
}

const ACCOUNT_TYPES = [
  { value: 'DEMO', label: 'Demo' },
  { value: 'LIVE', label: 'Live' },
  { value: 'PROP', label: 'Prop' },
] as const

export function AccountForm({ mode, account, onSubmit, onCancel }: AccountFormProps) {
  const [name, setName] = useState(account?.name ?? '')
  const [accountType, setAccountType] = useState<Account['account_type']>(
    account?.account_type ?? 'PROP',
  )
  const [broker, setBroker] = useState(account?.broker ?? '')
  const [currency, setCurrency] = useState(account?.currency ?? 'USD')
  const [openedOn, setOpenedOn] = useState(account?.opened_on ?? localDay())
  const [balance, setBalance] = useState(
    account === undefined ? '' : formatMinorForInput(account.initial_balance_minor),
  )

  const [thresholds, setThresholds] = useState<ThresholdTexts>(() => ({
    riskPctMax: account?.risk_pct_max_bp == null ? '' : formatScaled(account.risk_pct_max_bp, 100),
    rrMin: account?.rr_min_hundredths == null ? '' : formatScaled(account.rr_min_hundredths, 100),
  }))
  const [thresholdErrors, setThresholdErrors] = useState<Partial<Record<keyof ThresholdTexts, string>>>({})

  const [balanceError, setBalanceError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setSubmitError(null)
    setBalanceError(null)

    const rules = parseThresholds(thresholds)
    setThresholdErrors(rules.ok ? {} : rules.errors)

    let initialBalanceMinor: number
    try {
      initialBalanceMinor = parseMoneyToMinor(balance)
    } catch {
      setBalanceError('Enter an amount like 10000.00 — at most two decimal places.')
      return
    }
    if (!rules.ok) return

    setSaving(true)
    try {
      await onSubmit({
        name,
        account_type: accountType,
        broker,
        currency,
        opened_on: openedOn,
        initial_balance_minor: initialBalanceMinor,
        risk_pct_max_bp: rules.risk_pct_max_bp,
        rr_min_hundredths: rules.rr_min_hundredths,
      })
    } catch (cause: unknown) {
      // Nothing is cleared. Whatever was typed is still typed.
      setSubmitError(cause instanceof Error ? cause.message : 'Could not save the account.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
      <div className={styles.grid}>
        <Field label="Name">
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              value={name}
              required
              autoFocus={mode === 'create'}
              onChange={(event) => { setName(event.target.value) }}
            />
          )}
        </Field>

        <Field label="Type">
          {({ id, describedBy }) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              value={accountType}
              onChange={(event) => { setAccountType(event.target.value as Account['account_type']) }}
            >
              {ACCOUNT_TYPES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field label="Broker">
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              value={broker}
              required
              onChange={(event) => { setBroker(event.target.value) }}
            />
          )}
        </Field>

        <Field label="Currency">
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              value={currency}
              required
              maxLength={3}
              onChange={(event) => { setCurrency(event.target.value.toUpperCase()) }}
            />
          )}
        </Field>

        <Field label="Opened on">
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              type="date"
              dir="ltr"
              value={openedOn}
              required
              onChange={(event) => { setOpenedOn(event.target.value) }}
            />
          )}
        </Field>

        <Field
          label="Starting balance"
          hint="Two decimal places, e.g. 10000.00"
          {...(balanceError !== null ? { error: balanceError } : {})}
        >
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              inputMode="decimal"
              dir="ltr"
              value={balance}
              required
              placeholder="10000.00"
              onChange={(event) => { setBalance(event.target.value) }}
            />
          )}
        </Field>

        <ThresholdFields texts={thresholds} onChange={setThresholds} errors={thresholdErrors} />
      </div>

      {submitError !== null && (
        <p className={styles.error} role="alert">
          {submitError}
        </p>
      )}

      <div className={styles.actions}>
        {onCancel !== undefined && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button variant="primary" type="submit" disabled={saving}>
          {saving ? 'Saving…' : mode === 'create' ? 'Create account' : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}
