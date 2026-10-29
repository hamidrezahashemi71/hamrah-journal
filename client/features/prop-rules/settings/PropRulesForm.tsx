import { useState, type FormEvent, type ReactNode } from 'react'

import type { Account } from '../../../../shared/schemas/account.ts'
import type { GuardSettings, PropPhase } from '../../../../shared/schemas/guard-settings.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Field, Select, StepperInput, type FieldHelp } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { announceRulesChanged, readGuardSettings, savePropRules } from '../../live-guard/api.ts'
import { LIVE_GUARD_WORDS } from '../../live-guard/locale/index.ts'
import settings from '../../settings/Settings.module.css'
import { SurvivalFields } from '../../survive/SurvivalFields.tsx'
import { parsePropRules, PROP_STEP_OF, propTextsOf, type PropBox, type PropRulesRefusals, type PropRulesTexts } from './propRulesText.ts'
import styles from './PropRulesForm.module.css'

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
export function PropRulesForm({ account }: { account: Account }) {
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
  const [said, setSaid] = useState<'saving' | 'saved' | 'failed' | null>(null)

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    const parsed = parsePropRules(texts)
    setRefused(parsed.ok ? {} : parsed.refused)
    if (!parsed.ok) return void setSaid(null)
    setSaid('saving')
    try {
      await savePropRules(account.id, parsed.settings)
      announceRulesChanged()
      setSaid('saved')
    } catch {
      // Nothing is cleared. Whatever was typed is still typed.
      setSaid('failed')
    }
  }
  const set = (next: Partial<PropRulesTexts>): void => { setTexts({ ...texts, ...next }); setSaid(null) }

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
    <form className={settings.form} noValidate data-prop-rules-form onSubmit={(event) => { void save(event) }}>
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
      <div className={settings.inline}>
        <Button type="submit" variant="primary" disabled={said === 'saving'} data-prop-rules-save>
          {said === 'saving' ? words.saving : words.save}
        </Button>
      </div>
      {said === 'saved' && <p className={settings.intro} role="status" data-prop-rules-said="saved">{words.saved}</p>}
      {said === 'failed' && <p className={settings.error} role="alert" data-prop-rules-said="failed">{words.saveError}</p>}
    </form>
  )
}
