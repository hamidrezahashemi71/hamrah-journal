import { useState } from 'react'

import { balanceShown } from '../../../../shared/day-mood/gate.ts'
import type { Account } from '../../../../shared/schemas/account.ts'
import { MOODS, type Mood } from '../../../../shared/schemas/day-mood.ts'
import { DayRulesSchema, FIRST_TOUCH_WARNING_MAX, type GuardSettings } from '../../../../shared/schemas/guard-settings.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, InfoHint, StepperInput, TextInput } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { DAY_MOOD_WORDS } from '../../day-mood/locale/index.ts'
import { readGuardSettings, saveDayRules } from '../../live-guard/api.ts'
import { countOf, readWhole, stepOf } from '../../live-guard/settings/guardSettingsText.ts'
import { DAY_RULES_CHANGED } from '../api.ts'
import { DAY_RULES_WORDS } from '../locale/index.ts'
import { useDirty, useSettingsBlock, type BlockProps } from '../../settings/CategoryForm.tsx'
import settings from '../../settings/Settings.module.css'

const MAX_TRADES_STEP = stepOf('max_trades_per_day', 'whole')

/**
 * **Settings → «حساب» → «قوانین روز»** (GREEN-2, D-668): one account's day rules — the most trades (Q2, R6), the moods
 * that end the day (Q1, R29), whether the balance shows during it (G8, the outcome-blindness of GREEN-2 item 4), and
 * GREEN-3's two. Saved by their own route, so the account's thresholds are never written from here, nor these from
 * there; since UX-6B (D-819) through the category's «ذخیره». Everything they do is a warning.
 *
 * The account picker, «سازگاری قوانین» above it and the prop, executor and conversation blocks around it were this
 * section's until UX-6B; they are the page's and their own blocks now (`settings/blockViews.tsx`).
 */
export function DayRulesBlock({ account }: BlockProps) {
  return account === null ? null : <Rules key={account.id} account={account} />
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
  const errorText = useErrorText()
  const read = readWhole(maxTrades)
  const urgeRead = /^\d{1,3}$/.test(urge.trim()) ? Number(urge.trim()) : undefined
  const rules = DayRulesSchema.safeParse({
    max_trades_per_day: read ?? null, end_moods: MOODS.filter((mood) => moods.includes(mood)), balance_intraday: balance,
    first_touch_warning: firstTouch.trim(), missed_urge_minutes: urgeRead ?? -1,
  })
  const firstTouchBad = !DayRulesSchema.shape.first_touch_warning.safeParse(firstTouch.trim()).success
  const urgeBad = !DayRulesSchema.shape.missed_urge_minutes.safeParse(urgeRead ?? -1).success
  const valid = read !== undefined && rules.success
  const { dirty, markSaved } = useDirty({ maxTrades, moods, balance, firstTouch, urge })

  useSettingsBlock('day-rules', {
    dirty,
    valid,
    save: async () => {
      if (!rules.success || read === undefined) return { state: 'refused' }
      const sent = { maxTrades, moods, balance, firstTouch, urge }
      try {
        await saveDayRules(account.id, rules.data)
        window.dispatchEvent(new Event(DAY_RULES_CHANGED))
        markSaved(sent)
        return { state: 'saved' }
      } catch (cause: unknown) {
        return { state: 'failed', reason: errorText(cause, words.saveError) }
      }
    },
  })

  return (
    <section className={`${settings.section} ${settings.form}`} aria-label={words.dayRules} data-day-rules-form>
      <h3 className={settings.legend}>{words.dayRules}</h3>
      <Field label={words.maxTrades} hint={words.maxTradesHint} {...(read === undefined ? { error: words.maxTradesError } : {})}>
        {({ id, describedBy, invalid }) => (
          <StepperInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode="numeric" value={maxTrades} placeholder="" data-day-rule="maxTrades"
            step={MAX_TRADES_STEP} labels={step} onStep={(text) => { setMaxTrades(text) }} onChange={(event) => { setMaxTrades(event.target.value) }} />
        )}
      </Field>
      <fieldset className={settings.checklist}>
        <legend className={`${settings.meta} ${settings.legendHint}`}>{words.endMoods}<InfoHint text={words.endMoodsHint} /></legend>
        {MOODS.map((mood) => (
          <label key={mood} className={settings.tick}>
            <input type="checkbox" checked={moods.includes(mood)} data-end-mood={mood}
              onChange={(event) => { setMoods(event.target.checked ? [...moods, mood] : moods.filter((one) => one !== mood)) }} />
            <span>{names[mood]}</span>
          </label>
        ))}
      </fieldset>
      <span className={settings.tickRow}>
        <label className={settings.tick}>
          <input type="checkbox" checked={balanceShown(balance, account.account_type)} data-day-rule="balance"
            onChange={(event) => { setBalance(event.target.checked ? 1 : 0) }} />
          <span>{words.balance}</span>
        </label>
        <InfoHint text={words.balanceHint} />
      </span>
      <Field label={words.firstTouch} hint={words.firstTouchHint} {...(firstTouchBad ? { error: words.firstTouchError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="auto" maxLength={FIRST_TOUCH_WARNING_MAX} value={firstTouch} data-day-rule="firstTouch"
            onChange={(event) => { setFirstTouch(event.target.value) }} />
        )}
      </Field>
      <Field label={words.missedUrge} hint={words.missedUrgeHint} {...(urgeBad ? { error: words.missedUrgeError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode="numeric" value={urge} data-day-rule="missedUrge"
            onChange={(event) => { setUrge(event.target.value) }} />
        )}
      </Field>
    </section>
  )
}
