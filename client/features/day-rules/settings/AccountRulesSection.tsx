import { useState, type FormEvent } from 'react'

import { balanceShown } from '../../../../shared/day-mood/gate.ts'
import type { Account } from '../../../../shared/schemas/account.ts'
import { MOODS, type Mood } from '../../../../shared/schemas/day-mood.ts'
import { DayRulesSchema, FIRST_TOUCH_WARNING_MAX, type GuardSettings } from '../../../../shared/schemas/guard-settings.ts'
import { readLastAccount } from '../../../app/landing.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Field, InfoHint, Select, StepperInput, TextInput } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { listAccounts } from '../../accounts/api.ts'
import { DAY_MOOD_WORDS } from '../../day-mood/locale/index.ts'
import { readGuardSettings, saveDayRules } from '../../live-guard/api.ts'
import { countOf, readWhole, stepOf } from '../../live-guard/settings/guardSettingsText.ts'
import { DAY_RULES_CHANGED } from '../api.ts'
import { DAY_RULES_WORDS } from '../locale/index.ts'
import { PropRulesForm } from '../../prop-rules/settings/PropRulesForm.tsx'
import { ExecRulesForm } from '../../plan-executor/settings/ExecRulesForm.tsx'
import { AiRulesForm } from '../../ai-chat/settings/AiRulesForm.tsx'
import { RulesBanner } from '../../survive/RulesBanner.tsx'
import settings from '../../settings/Settings.module.css'

const MAX_TRADES_STEP = stepOf('max_trades_per_day', 'whole')

/**
 * **Settings → «حساب» → «قوانین روز»** (GREEN-2, D-668): one account's three day rules — the most trades (Q2, R6), the
 * moods that end the day (Q1, R29) and whether the balance shows during it (G8). Saved by their own route, so the
 * account editor's thresholds are never written from here, nor these from there. Everything they do is a warning.
 *
 * **And «قوانین پراپ» under them** (PROP-2, D-679): the prop firm's rules, moved here from the account editor — one
 * place for an account's rules. The picker lists the archived accounts after the open ones, marked so, because a
 * finished challenge may still be given its firm's rules to read its figures back (the header's tracker).
 *
 * **And «اجرای پلن» last** (EXEC-1, PLAN-SWEEP): the executor's switch, the sweep's mode, the EA's heartbeat, the token.
 *
 * **«سازگاری قوانین» first** (SURVIVE-1 §4): his rules against his prop's, above every form that fixes them.
 */
export function AccountRulesSection() {
  const words = useWords(DAY_RULES_WORDS).settings
  const accounts = useResource((signal) => listAccounts(signal), [])
  const all = accounts.data ?? []
  const open = all.filter((account) => account.archived_at === null)
  const listed = [...open, ...all.filter((account) => account.archived_at !== null)]
  const [chosen, setChosen] = useState<string | null>(() => readLastAccount(() => window.localStorage))
  const account = listed.find((one) => one.id === chosen) ?? open[0] ?? null

  return (
    <section className={settings.section} aria-label={words.title} data-settings="account-rules">
      <h2 className={settings.title}>{words.title}</h2>
      <p className={settings.intro}>{words.intro}</p>
      {accounts.data !== null && open.length === 0 && <p className={settings.intro}>{words.noAccount}</p>}
      {account !== null && (
        <>
          <Field label={words.account}>
            {({ id }) => (
              <Select id={id} value={account.id} data-rules-account onChange={(event) => { setChosen(event.target.value) }}>
                {listed.map((one) => <option key={one.id} value={one.id}>{one.archived_at === null ? one.name : words.archived(one.name)}</option>)}
              </Select>
            )}
          </Field>
          <RulesBanner key={`banner-${account.id}`} accountId={account.id} />
          <Rules key={account.id} account={account} />
          <PropRulesForm key={`prop-${account.id}`} account={account} />
          <ExecRulesForm key={`exec-${account.id}`} account={account} />
          <AiRulesForm key={`ai-${account.id}`} account={account} />
        </>
      )}
    </section>
  )
}

function Rules({ account }: { account: Account }) {
  const words = useWords(DAY_RULES_WORDS).settings
  const stored = useResource((signal) => readGuardSettings(account.id, signal), [account.id])
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  return stored.data === null ? null : <RulesForm account={account} stored={stored.data} />
}

function RulesForm({ account, stored }: { account: Account; stored: GuardSettings }) {
  const words = useWords(DAY_RULES_WORDS).settings
  const step = useWords(COMMON_WORDS).step
  const names = useWords(DAY_MOOD_WORDS).names
  const [maxTrades, setMaxTrades] = useState(countOf(stored.max_trades_per_day))
  const [moods, setMoods] = useState<readonly Mood[]>(stored.end_moods)
  // Null until he touches the switch: the account's type decides, and goes on deciding if the type changes (D-664).
  const [balance, setBalance] = useState(stored.balance_intraday)
  // GREEN-3 (D-686): his words for a FIRST_TOUCH entry, and the urge window after a missed setup.
  const [firstTouch, setFirstTouch] = useState(stored.first_touch_warning)
  const [urge, setUrge] = useState(String(stored.missed_urge_minutes))
  const [said, setSaid] = useState<'saving' | 'saved' | 'failed' | null>(null)
  const read = readWhole(maxTrades)
  const urgeRead = /^\d{1,3}$/.test(urge.trim()) ? Number(urge.trim()) : undefined
  const rules = DayRulesSchema.safeParse({
    max_trades_per_day: read ?? null, end_moods: MOODS.filter((mood) => moods.includes(mood)), balance_intraday: balance,
    first_touch_warning: firstTouch.trim(), missed_urge_minutes: urgeRead ?? -1,
  })
  const firstTouchBad = !DayRulesSchema.shape.first_touch_warning.safeParse(firstTouch.trim()).success
  const urgeBad = !DayRulesSchema.shape.missed_urge_minutes.safeParse(urgeRead ?? -1).success
  const valid = read !== undefined && rules.success

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!rules.success || read === undefined) return
    setSaid('saving')
    try {
      await saveDayRules(account.id, rules.data)
      window.dispatchEvent(new Event(DAY_RULES_CHANGED))
      setSaid('saved')
    } catch {
      setSaid('failed')
    }
  }
  const changed = (): void => { setSaid(null) }

  return (
    <form className={settings.form} noValidate data-day-rules-form onSubmit={(event) => { void save(event) }}>
      <h3 className={settings.legend}>{words.dayRules}</h3>
      <Field label={words.maxTrades} hint={words.maxTradesHint} {...(read === undefined ? { error: words.maxTradesError } : {})}>
        {({ id, describedBy, invalid }) => (
          <StepperInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode="numeric" value={maxTrades} placeholder="" data-day-rule="maxTrades"
            step={MAX_TRADES_STEP} labels={step} onStep={(text) => { setMaxTrades(text); changed() }} onChange={(event) => { setMaxTrades(event.target.value); changed() }} />
        )}
      </Field>
      <fieldset className={settings.checklist}>
        <legend className={`${settings.meta} ${settings.legendHint}`}>{words.endMoods}<InfoHint text={words.endMoodsHint} /></legend>
        {MOODS.map((mood) => (
          <label key={mood} className={settings.tick}>
            <input type="checkbox" checked={moods.includes(mood)} data-end-mood={mood}
              onChange={(event) => { setMoods(event.target.checked ? [...moods, mood] : moods.filter((one) => one !== mood)); changed() }} />
            <span>{names[mood]}</span>
          </label>
        ))}
      </fieldset>
      <span className={settings.tickRow}>
        <label className={settings.tick}>
          <input type="checkbox" checked={balanceShown(balance, account.account_type)} data-day-rule="balance"
            onChange={(event) => { setBalance(event.target.checked ? 1 : 0); changed() }} />
          <span>{words.balance}</span>
        </label>
        <InfoHint text={words.balanceHint} />
      </span>
      <Field label={words.firstTouch} hint={words.firstTouchHint} {...(firstTouchBad ? { error: words.firstTouchError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="auto" maxLength={FIRST_TOUCH_WARNING_MAX} value={firstTouch} data-day-rule="firstTouch"
            onChange={(event) => { setFirstTouch(event.target.value); changed() }} />
        )}
      </Field>
      <Field label={words.missedUrge} hint={words.missedUrgeHint} {...(urgeBad ? { error: words.missedUrgeError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode="numeric" value={urge} data-day-rule="missedUrge"
            onChange={(event) => { setUrge(event.target.value); changed() }} />
        )}
      </Field>
      <div className={settings.inline}>
        <Button type="submit" variant="primary" disabled={said === 'saving' || !valid} data-day-rules-save>
          {said === 'saving' ? words.saving : words.save}
        </Button>
      </div>
      {said === 'saved' && <p className={settings.intro} role="status" data-day-rules-said="saved">{words.saved}</p>}
      {said === 'failed' && <p className={settings.error} role="alert" data-day-rules-said="failed">{words.saveError}</p>}
    </form>
  )
}
