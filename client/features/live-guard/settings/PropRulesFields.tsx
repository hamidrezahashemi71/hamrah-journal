import type { ReactNode } from 'react'

import type { PropBasis } from '../../../../shared/schemas/guard-settings.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Field, Select } from '../../../design/index.ts'
import { LIVE_GUARD_WORDS } from '../locale/index.ts'
import styles from './GuardSettingsForm.module.css'

const BASES: readonly PropBasis[] = ['balance_sod', 'equity_now']

/**
 * **«قوانین پراپ» — the prop firm's two limits and what they are of** (PROP-1, D-644), a group of its own inside the
 * guard's form: the same row is saved, so one press saves both. The boxes are the form's own (`box`), with its steps and
 * its refusals; the basis is a choice, never empty — the day's start balance unless he picks the equity.
 */
export function PropRulesFields({ box, basis, onBasis }: {
  box: (name: 'propOpenRisk' | 'propFloating', label: string, hint: string, error: string) => ReactNode
  basis: PropBasis
  onBasis: (basis: PropBasis) => void
}) {
  const words = useWords(LIVE_GUARD_WORDS).prop.settings
  return (
    <fieldset className={styles.group} data-prop-rules>
      <legend className={styles.title}>{words.title}</legend>
      <p className={styles.intro}>{words.intro}</p>
      <div className={styles.grid}>
        {box('propOpenRisk', words.openRisk, words.openRiskHint, words.error)}
        {box('propFloating', words.floating, words.floatingHint, words.error)}
        <Field label={words.basis}>
          {({ id, describedBy }) => (
            <Select id={id} aria-describedby={describedBy} value={basis} data-guard-setting="propBasis"
              onChange={(event) => { onBasis(event.target.value === 'equity_now' ? 'equity_now' : 'balance_sod') }}>
              {BASES.map((one) => <option key={one} value={one}>{words.basisOptions[one]}</option>)}
            </Select>
          )}
        </Field>
      </div>
    </fieldset>
  )
}
