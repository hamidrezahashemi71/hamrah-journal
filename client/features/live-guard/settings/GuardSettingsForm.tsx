import { useState, type FormEvent } from 'react'

import type { GuardSettings } from '../../../../shared/schemas/guard-settings.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Field, StepperInput, TextInput } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { readGuardSettings, saveGuardSettings } from '../api.ts'
import { LIVE_GUARD_WORDS } from '../locale/index.ts'
import { SuggestionButtons } from '../../day-context/SuggestionButtons.tsx'
import { maskClock } from './clockMask.ts'
import { parseGuardSettings, STEP_OF, textsOf, type Box, type GuardSettingsRefusals, type GuardSettingsTexts } from './guardSettingsText.ts'
import { PropRulesFields } from './PropRulesFields.tsx'
import styles from './GuardSettingsForm.module.css'

/**
 * **The live guard's thresholds for one account** (5L-A-2) — what migration 0018 stores and 5L-A left without a
 * form. Under the account's own form, because the two limits the guard also judges by — the daily loss and the risk
 * per trade — are the account's, set there, and are deliberately not repeated here: one rule, one number (D-388).
 *
 * The daily risk budget, the profit lock's trigger and level, and when the broker's day ends (5L-B1) are four more
 * boxes of the same form. The day's end is empty until he has measured it, and R14 is off until then. The most adds a
 * pyramid may have (5L-B2, R12) is the last box of the grid; the prop firm's two limits and their basis (PROP-1, R27,
 * R28) are a group of their own under it, «قوانین پراپ». Under the boxes, one tick: whether the guard records his trades from
 * MetaTrader by itself (5L-B) — the only setting that is a switch, on unless he turns it off.
 *
 * Validation only; no rule lives here. An empty box switches its rule off, which is how R6 and R7 start. A save that
 * fails keeps what he typed (UX rule 4), and the form is its own — saving it never touches the account above.
 *
 * **UX-3:** a count or a percentage has its two step buttons (`STEP_OF`); a clock box writes its own colon
 * (`maskClock`); and a save that went through tells the page (`onSaved`), which closes the panel as the account's own
 * save does — so there is no "Saved." line any more: the panel closing is the answer.
 */
export function GuardSettingsForm({ accountId, onSaved }: { accountId: string; onSaved: () => void }) {
  const words = useWords(LIVE_GUARD_WORDS).settings
  const { data, error } = useResource((signal) => readGuardSettings(accountId, signal), [accountId])

  return (
    <section className={styles.section} aria-label={words.title} data-guard-settings>
      <h3 className={styles.title}>{words.title}</h3>
      <p className={styles.intro}>{words.intro}</p>
      {error !== null && <p className={styles.error} role="alert">{words.loadError}</p>}
      {data !== null && <Loaded key={accountId} accountId={accountId} stored={data} onSaved={onSaved} />}
    </section>
  )
}

function Loaded({ accountId, stored, onSaved }: { accountId: string; stored: GuardSettings; onSaved: () => void }) {
  const words = useWords(LIVE_GUARD_WORDS).settings
  const step = useWords(COMMON_WORDS).step
  const errorText = useErrorText()
  const [texts, setTexts] = useState<GuardSettingsTexts>(() => textsOf(stored))
  const [autoRecord, setAutoRecord] = useState(stored.auto_record === 1)
  const [refused, setRefused] = useState<GuardSettingsRefusals>({})
  const [state, setState] = useState<{ phase: 'idle' | 'saving' } | { phase: 'failed'; error: string }>({ phase: 'idle' })

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const parsed = parseGuardSettings(texts, autoRecord)
    setRefused(parsed.ok ? {} : parsed.refused)
    if (!parsed.ok) return void setState({ phase: 'idle' })

    setState({ phase: 'saving' })
    try {
      await saveGuardSettings(accountId, parsed.settings)
      onSaved()
    } catch (cause: unknown) {
      // Nothing is cleared. Whatever was typed is still typed.
      setState({ phase: 'failed', error: errorText(cause, words.saveError) })
    }
  }

  const type = (name: Box, text: string): void => {
    setTexts({ ...texts, [name]: text })
    setState({ phase: 'idle' })
  }

  const box = (name: Box, label: string, hint: string, error: string, placeholder: string, mode: 'numeric' | 'decimal' | 'clock') => {
    const spec = STEP_OF[name]
    return (
      <Field label={label} hint={hint} {...(refused[name] === true ? { error } : {})}>
        {({ id, describedBy, invalid }) => {
          const shared = { id, 'aria-describedby': describedBy, invalid, dir: 'ltr', value: texts[name], placeholder, 'data-guard-setting': name } as const
          if (mode === 'clock') {
            return <TextInput {...shared} inputMode="numeric" maxLength={5} onChange={(event) => { type(name, maskClock(event.target.value)) }} />
          }
          if (spec === undefined) return <TextInput {...shared} inputMode={mode} onChange={(event) => { type(name, event.target.value) }} />
          return <StepperInput {...shared} inputMode={mode} step={spec} labels={step} onStep={(text) => { type(name, text) }} onChange={(event) => { type(name, event.target.value) }} />
        }}
      </Field>
    )
  }

  return (
    <form className={styles.form} onSubmit={(event) => void handleSubmit(event)} noValidate>
      <div className={styles.grid}>
        {box('noStopSeconds', words.noStop, words.noStopHint, words.noStopError, '60', 'numeric')}
        {box('revengeMinutes', words.revenge, words.revengeHint, words.revengeError, '15', 'numeric')}
        {box('drawdownMax', words.drawdown, words.drawdownHint, words.drawdownError, '3.00', 'decimal')}
        {box('maxTrades', words.maxTrades, words.maxTradesHint, words.maxTradesError, '', 'numeric')}
        {box('allowedFrom', words.hoursFrom, words.hoursHint, words.hoursError, '09:00', 'clock')}
        {box('allowedTo', words.hoursTo, words.hoursHint, words.hoursError, '21:00', 'clock')}
        {box('budget', words.budget, words.budgetHint, words.budgetError, '2.00', 'decimal')}
        {box('lockTrigger', words.lockTrigger, words.lockTriggerHint, words.lockTriggerError, '2.00', 'decimal')}
        {box('lockLevel', words.lockLevel, words.lockLevelHint, words.lockLevelError, '1.00', 'decimal')}
        {box('rollover', words.rollover, words.rolloverHint, words.rolloverError, '', 'clock')}
        {box('maxAdds', words.maxAdds, words.maxAddsHint, words.maxAddsError, '2', 'numeric')}
        {box('ctxWith', words.ctxWith, words.ctxWithHint, words.weightError, '1.00', 'decimal')}
        {box('ctxRange', words.ctxRange, words.ctxRangeHint, words.weightError, '0.75', 'decimal')}
        {box('ctxAgainst', words.ctxAgainst, words.ctxAgainstHint, words.weightError, '0.50', 'decimal')}
        {box('newsWeight', words.newsWeight, words.newsWeightHint, words.weightError, '0.50', 'decimal')}
        <SuggestionButtons accountId={accountId} onFill={type} />
      </div>
      <PropRulesFields box={(name, label, hint, error) => box(name, label, hint, error, '2.00', 'decimal')} basis={texts.propBasis}
        onBasis={(propBasis) => { setTexts({ ...texts, propBasis }); setState({ phase: 'idle' }) }} />
      <label className={styles.tick}>
        <input type="checkbox" checked={autoRecord} data-guard-setting="autoRecord" onChange={(event) => { setAutoRecord(event.target.checked); setState({ phase: 'idle' }) }} />
        <span>{words.autoRecord}</span>
        <span className={styles.tickHint}>{words.autoRecordHint}</span>
      </label>
      {refused.hours === true && <p className={styles.error} role="alert">{words.hoursPairError}</p>}
      {state.phase === 'failed' && <p className={styles.error} role="alert">{state.error}</p>}
      <div className={styles.actions}>
        <Button variant="secondary" type="submit" disabled={state.phase === 'saving'}>
          {state.phase === 'saving' ? words.saving : words.save}
        </Button>
      </div>
    </form>
  )
}
