import { useState, type ReactNode } from 'react'

import { formatMinorForInput, parseMoneyToMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import { localDay } from '../../../shared/time.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Field, Select, TextInput } from '../../design/index.ts'
import type { AccountInput } from './api.ts'
import { parseBrokerAccount } from './brokerAccount.ts'
import { BrokerAccountField } from './BrokerAccountField.tsx'
import { isSim } from '../sim/simClock.ts'
import { ACCOUNTS_WORDS } from './locale/index.ts'
import { parseThresholds, ThresholdFields, type ThresholdRefusals, type ThresholdTexts } from './ThresholdFields.tsx'
import { useSurvivalBp } from '../survive/useSurvival.ts'
import styles from './AccountForm.module.css'

/**
 * **An account's facts and its three thresholds, as boxes** — the create form's (`AccountForm`, on `#/accounts`) and
 * Settings → «حساب»'s (`AccountFactsBlock`, UX-6B, D-820), one copy for both.
 *
 * Two things it is careful about:
 *
 * 1. **Money never becomes a float.** The balance field is text, and it goes through `parseMoneyToMinor` — the same
 *    parser the tests cover at the `.005` boundary — so what leaves here is an integer number of minor units.
 * 2. **A refused box keeps its text** (UX rule 4): `parse` marks every refusal at once, then the caller decides.
 *
 * `texts` is what is in the boxes, for a caller that compares it with what was saved.
 */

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

export type AccountParse = { readonly ok: true; readonly input: AccountInput } | { readonly ok: false }

export function useAccountFields(account: Account | undefined, focus: 'first-box' | 'none'): {
  readonly fields: ReactNode
  readonly texts: unknown
  readonly parse: () => AccountParse
} {
  const words = useWords(ACCOUNTS_WORDS).form
  const survivalBp = useSurvivalBp(account?.id ?? null)

  const [name, setName] = useState(account?.name ?? '')
  const [accountType, setAccountType] = useState<Account['account_type']>(account?.account_type ?? (isSim() ? 'SIM' : 'PROP'))
  const [broker, setBroker] = useState(account?.broker ?? '')
  const [currency, setCurrency] = useState(account?.currency ?? 'USD')
  const [openedOn, setOpenedOn] = useState(account?.opened_on ?? localDay())
  const [balance, setBalance] = useState(account === undefined ? '' : formatMinorForInput(account.initial_balance_minor))
  const [thresholds, setThresholds] = useState<ThresholdTexts>(() => ({
    riskPctMax: account?.risk_pct_max_bp == null ? '' : formatScaled(account.risk_pct_max_bp, 100),
    dailyLossMax: account?.daily_loss_max_bp == null ? '' : formatScaled(account.daily_loss_max_bp, 100),
    rrMin: account?.rr_min_hundredths == null ? '' : formatScaled(account.rr_min_hundredths, 100),
  }))
  const [thresholdRefusals, setThresholdRefusals] = useState<ThresholdRefusals>({})
  // D-244's escape hatch: the one place a binding can be changed deliberately, and the only other
  // writer is the day sync's one-time question (`SyncBinding`).
  const [mt5Account, setMt5Account] = useState(account?.mt5_account_number == null ? '' : String(account.mt5_account_number))
  const [mt5AccountRefused, setMt5AccountRefused] = useState(false)
  const [balanceRefused, setBalanceRefused] = useState(false)

  function parse(): AccountParse {
    setBalanceRefused(false)
    setMt5AccountRefused(false)
    const rules = parseThresholds(thresholds)
    setThresholdRefusals(rules.ok ? {} : rules.refused)
    // Every refusal is collected before any `return`, so a form with two bad boxes marks both rather
    // than sending him round again for the second one.
    const brokerAccount = parseBrokerAccount(mt5Account)
    if (!brokerAccount.ok) setMt5AccountRefused(true)
    let initialBalanceMinor: number
    try {
      initialBalanceMinor = parseMoneyToMinor(balance)
    } catch {
      setBalanceRefused(true)
      return { ok: false }
    }
    if (!rules.ok || !brokerAccount.ok) return { ok: false }
    return {
      ok: true,
      input: {
        name,
        account_type: accountType,
        broker,
        currency,
        opened_on: openedOn,
        initial_balance_minor: initialBalanceMinor,
        risk_pct_max_bp: rules.risk_pct_max_bp,
        rr_min_hundredths: rules.rr_min_hundredths,
        daily_loss_max_bp: rules.daily_loss_max_bp,
        mt5_account_number: brokerAccount.value,
      },
    }
  }

  const fields = (
    <div className={styles.grid}>
      <Field label={words.name}>
        {({ id, describedBy }) => (
          <TextInput id={id} aria-describedby={describedBy} value={name} required autoFocus={focus === 'first-box'} onChange={(event) => { setName(event.target.value) }} />
        )}
      </Field>
      <Field label={words.type}>
        {({ id, describedBy }) => (
          <Select id={id} aria-describedby={describedBy} value={accountType} onChange={(event) => { setAccountType(event.target.value as Account['account_type']) }}>
            {ACCOUNT_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </Select>
        )}
      </Field>
      <Field label={words.broker}>
        {({ id, describedBy }) => <TextInput id={id} aria-describedby={describedBy} value={broker} required onChange={(event) => { setBroker(event.target.value) }} />}
      </Field>
      <Field label={words.currency}>
        {({ id, describedBy }) => (
          <TextInput id={id} aria-describedby={describedBy} value={currency} required maxLength={3} dir="ltr" onChange={(event) => { setCurrency(event.target.value.toUpperCase()) }} />
        )}
      </Field>
      <Field label={words.openedOn}>
        {({ id, describedBy }) => <TextInput id={id} aria-describedby={describedBy} type="date" dir="ltr" value={openedOn} required onChange={(event) => { setOpenedOn(event.target.value) }} />}
      </Field>
      <Field label={words.startingBalance} hint={words.balanceHint} {...(balanceRefused ? { error: words.balanceError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} inputMode="decimal" dir="ltr" value={balance} required placeholder="10000.00" onChange={(event) => { setBalance(event.target.value) }} />
        )}
      </Field>
      <BrokerAccountField value={mt5Account} refused={mt5AccountRefused} onChange={setMt5Account} />
      <ThresholdFields texts={thresholds} onChange={setThresholds} refused={thresholdRefusals} survivalBp={survivalBp} />
    </div>
  )

  return { fields, texts: [name, accountType, broker, currency, openedOn, balance, thresholds, mt5Account], parse }
}
