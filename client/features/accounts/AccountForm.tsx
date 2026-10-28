import { useState, type FormEvent } from 'react'

import { formatMinorForInput, parseMoneyToMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import { localDay } from '../../../shared/time.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Button, Field, Select, TextInput } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import type { AccountInput } from './api.ts'
import { parseBrokerAccount } from './brokerAccount.ts'
import { BrokerAccountField } from './BrokerAccountField.tsx'
import { isSim } from '../sim/simClock.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import { parseThresholds, ThresholdFields, type ThresholdRefusals, type ThresholdTexts } from './ThresholdFields.tsx'
import { useSurvivalBp } from '../survive/useSurvival.ts'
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

/**
 * Latin in both languages (R4), so these are values with a name, not locale words. «Sim» likewise (§83, PROPOSED): the
 * simulator's account, the only type its journal offers — and one his own journal never offers (SIM-D2, D-737).
 */
const WORK_TYPES = [
  { value: 'DEMO', label: 'Demo' },
  { value: 'LIVE', label: 'Live' },
  { value: 'PROP', label: 'Prop' },
] as const
const SIM_TYPES = [{ value: 'SIM', label: 'Sim' }] as const
const ACCOUNT_TYPES: readonly { readonly value: Account['account_type']; readonly label: string }[] = isSim() ? SIM_TYPES : WORK_TYPES

export function AccountForm({ mode, account, onSubmit, onCancel }: AccountFormProps) {
  const words = useWords(ACCOUNTS_WORDS).form
  const survivalBp = useSurvivalBp(account?.id ?? null)
  const common = useWords(COMMON_WORDS)
  const errorText = useErrorText()

  const [name, setName] = useState(account?.name ?? '')
  const [accountType, setAccountType] = useState<Account['account_type']>(
    account?.account_type ?? (isSim() ? 'SIM' : 'PROP'),
  )
  const [broker, setBroker] = useState(account?.broker ?? '')
  const [currency, setCurrency] = useState(account?.currency ?? 'USD')
  const [openedOn, setOpenedOn] = useState(account?.opened_on ?? localDay())
  const [balance, setBalance] = useState(
    account === undefined ? '' : formatMinorForInput(account.initial_balance_minor),
  )

  const [thresholds, setThresholds] = useState<ThresholdTexts>(() => ({
    riskPctMax: account?.risk_pct_max_bp == null ? '' : formatScaled(account.risk_pct_max_bp, 100),
    dailyLossMax: account?.daily_loss_max_bp == null ? '' : formatScaled(account.daily_loss_max_bp, 100),
    rrMin: account?.rr_min_hundredths == null ? '' : formatScaled(account.rr_min_hundredths, 100),
  }))
  const [thresholdRefusals, setThresholdRefusals] = useState<ThresholdRefusals>({})

  // D-244's escape hatch: the one place a binding can be changed deliberately, and the only other
  // writer is the day sync's one-time question (`SyncBinding`).
  const [mt5Account, setMt5Account] = useState(
    account?.mt5_account_number == null ? '' : String(account.mt5_account_number),
  )
  const [mt5AccountRefused, setMt5AccountRefused] = useState(false)

  const [balanceRefused, setBalanceRefused] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setSubmitError(null)
    setBalanceRefused(false)
    setMt5AccountRefused(false)

    const rules = parseThresholds(thresholds)
    setThresholdRefusals(rules.ok ? {} : rules.refused)

    // Every refusal is collected before any `return`, so a form with two bad boxes marks both rather
    // than sending him round again for the second one.
    const broker_account = parseBrokerAccount(mt5Account)
    if (!broker_account.ok) setMt5AccountRefused(true)

    let initialBalanceMinor: number
    try {
      initialBalanceMinor = parseMoneyToMinor(balance)
    } catch {
      setBalanceRefused(true)
      return
    }
    if (!rules.ok || !broker_account.ok) return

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
        daily_loss_max_bp: rules.daily_loss_max_bp,
        mt5_account_number: broker_account.value,
      })
    } catch (cause: unknown) {
      // Nothing is cleared. Whatever was typed is still typed.
      setSubmitError(errorText(cause, words.saveError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
      <div className={styles.grid}>
        <Field label={words.name}>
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

        <Field label={words.type}>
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

        <Field label={words.broker}>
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

        <Field label={words.currency}>
          {({ id, describedBy }) => (
            <TextInput
              id={id}
              aria-describedby={describedBy}
              value={currency}
              required
              maxLength={3}
              dir="ltr"
              onChange={(event) => { setCurrency(event.target.value.toUpperCase()) }}
            />
          )}
        </Field>

        <Field label={words.openedOn}>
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
          label={words.startingBalance}
          hint={words.balanceHint}
          {...(balanceRefused ? { error: words.balanceError } : {})}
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

        <BrokerAccountField value={mt5Account} refused={mt5AccountRefused} onChange={setMt5Account} />

        <ThresholdFields texts={thresholds} onChange={setThresholds} refused={thresholdRefusals} survivalBp={survivalBp} />
      </div>

      {submitError !== null && (
        <p className={styles.error} role="alert">
          {submitError}
        </p>
      )}

      <div className={styles.actions}>
        {onCancel !== undefined && (
          <Button variant="secondary" onClick={onCancel}>
            {common.cancel}
          </Button>
        )}
        <Button variant="primary" type="submit" disabled={saving}>
          {saving ? words.saving : mode === 'create' ? words.create : words.saveChanges}
        </Button>
      </div>
    </form>
  )
}
