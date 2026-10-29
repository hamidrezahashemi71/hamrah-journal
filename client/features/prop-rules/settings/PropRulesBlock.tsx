import { useState, type ReactNode } from 'react'

import type { Account } from '../../../../shared/schemas/account.ts'
import type { GuardSettings, PropPhase } from '../../../../shared/schemas/guard-settings.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, Select, StepperInput, type FieldHelp } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { announceRulesChanged, readGuardSettings, savePropRules } from '../../live-guard/api.ts'
import { LIVE_GUARD_WORDS } from '../../live-guard/locale/index.ts'
import { useDirty, useSettingsBlock, type BlockProps } from '../../settings/CategoryForm.tsx'
import settings from '../../settings/Settings.module.css'
import { SurvivalFields } from '../../survive/SurvivalFields.tsx'
import { parsePropRules, PROP_STEP_OF, propTextsOf, type PropBox, type PropRulesRefusals, type PropRulesTexts } from './propRulesText.ts'
import styles from './PropRulesBlock.module.css'

/** The choices, in the order the form offers them. */
const CHOICES = {
  propBasis: ['balance_sod', 'equity_now'],
  dailyBasis: ['equity_sod', 'balance_sod'],
  totalMode: ['static', 'trailing'],
  phase: ['none', '1', '2', 'funded'],
} as const satisfies Record<string, readonly PropRulesTexts[keyof PropRulesTexts][]>
type Choice = keyof typeof CHOICES

/**
 * **Settings → «حساب» → «قوانین پراپ»** (PROP-1, D-644; moved here and grown by PROP-2, D-679): one account's prop firm
 * rules — PROP-1's two limits and their basis, the firm's daily and total drawdown with theirs (R30, R31), and the
 * challenge the header tracks. Saved by their own route, so the account editor's thresholds and «قوانین روز» are never
 * written from here, nor these from there. PROP-1's boxes keep their names (`data-guard-setting`). Everything they do
 * is a warning; nothing blocks a save. SURVIVE-1 adds R32, the second chance and the setup list (`SurvivalFields`), and a
 * save is announced so «سازگاری قوانین» reads again at once (`RULES_CHANGED`).
 */
export function PropRulesBlock({ account }: BlockProps) {
  return account === null ? null : <PropRules key={account.id} account={account} />
}

function PropRules({ account }: { account: Account }) {
  const words = useWords(LIVE_GUARD_WORDS).ceiling.settings
  const stored = useResource((signal) => readGuardSettings(account.id, signal), [account.id])
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  return stored.data === null ? null : <Loaded account={account} stored={stored.data} />
}

function Loaded({ account, stored }: { account: Account; stored: GuardSettings }) {
  const all = useWords(LIVE_GUARD_WORDS)
  const [prop, words] = [all.prop.settings, all.ceiling.settings]
  const step = useWords(COMMON_WORDS).step
  const [texts, setTexts] = useState<PropRulesTexts>(() => propTextsOf(stored))
  const [refused, setRefused] = useState<PropRulesRefusals>({})
  const errorText = useErrorText()
  const { dirty, markSaved } = useDirty(texts)

  useSettingsBlock('prop-rules', {
    dirty,
    valid: true,
    save: async () => {
      const sent = texts
      const parsed = parsePropRules(texts)
      setRefused(parsed.ok ? {} : parsed.refused)
      if (!parsed.ok) return { state: 'refused' }
      try {
        await savePropRules(account.id, parsed.settings)
        announceRulesChanged()
        markSaved(sent)
        return { state: 'saved' }
      } catch (cause: unknown) {
        // Nothing is cleared. Whatever was typed is still typed.
        return { state: 'failed', reason: errorText(cause, words.saveError) }
      }
    },
  })
  const set = (next: Partial<PropRulesTexts>): void => { setTexts({ ...texts, ...next }) }

  // `help`: a hint is an (i) beside the label; a note — a live figure — stays as text under the box (D-814).
  const box = (name: PropBox, label: string, help: FieldHelp, error: string, mode: 'decimal' | 'numeric'): ReactNode => (
    <Field label={label} {...help} {...(refused[name] === true ? { error } : {})}>
      {({ id, describedBy, invalid }) => (
        <StepperInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode={mode} value={texts[name]} placeholder="" data-guard-setting={name}
          step={PROP_STEP_OF[name]} labels={step} onStep={(text) => { set({ [name]: text }) }} onChange={(event) => { set({ [name]: event.target.value }) }} />
      )}
    </Field>
  )
  const choose = <C extends Choice>(name: C, label: string, options: Readonly<Record<(typeof CHOICES)[C][number], string>>): ReactNode => (
    <Field label={label}>
      {({ id, describedBy }) => (
        <Select id={id} aria-describedby={describedBy} value={texts[name]} data-guard-setting={name}
          onChange={(event) => { const value = CHOICES[name].find((one) => one === event.target.value); if (value !== undefined) set({ [name]: value }) }}>
          {CHOICES[name].map((one: (typeof CHOICES)[C][number]) => <option key={one} value={one}>{options[one]}</option>)}
        </Select>
      )}
    </Field>
  )

  return (
    <div className={`${settings.section} ${settings.form}`} data-prop-rules-form>
      <fieldset className={styles.group} data-prop-rules>
        <legend className={settings.legend}>{prop.title}</legend>
        <p className={settings.intro}>{prop.intro}</p>
        <div className={styles.grid}>
          {box('propOpenRisk', prop.openRisk, { hint: prop.openRiskHint }, prop.error, 'decimal')}
          {box('propFloating', prop.floating, { hint: prop.floatingHint }, prop.error, 'decimal')}
          {choose('propBasis', prop.basis, prop.basisOptions)}
          {box('dailyDd', words.dailyDd, { hint: words.dailyDdHint }, prop.error, 'decimal')}
          {choose('dailyBasis', words.dailyBasis, words.dailyBasisOptions)}
          {box('totalDd', words.totalDd, { hint: words.totalDdHint }, prop.error, 'decimal')}
          {choose('totalMode', words.totalMode, words.totalModeOptions)}
          {choose('phase', words.phase, words.phaseOptions satisfies Readonly<Record<PropPhase | 'none', string>>)}
          {box('target', words.target, { hint: words.targetHint }, prop.error, 'decimal')}
          {box('minDays', words.minDays, { hint: words.minDaysHint }, words.minDaysError, 'numeric')}
          <SurvivalFields texts={texts} set={set} box={(name, label, help) => box(name, label, help, prop.error, 'decimal')} />
        </div>
      </fieldset>
    </div>
  )
}
