import { useState } from 'react'

import type { Account } from '../../../../shared/schemas/account.ts'
import type { GuardSettings, PlanBuildRules } from '../../../../shared/schemas/guard-settings.ts'
import type { SetupFamily } from '../../../../shared/schemas/plan-sources.ts'
import { formatScaled } from '../../../../shared/price.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, InfoHint, TextInput } from '../../../design/index.ts'
import { readGuardSettings } from '../../live-guard/api.ts'
import { useDirty, useSettingsBlock, type BlockProps } from '../../settings/CategoryForm.tsx'
import settings from '../../settings/Settings.module.css'
import { savePlanBuildRules } from '../api.ts'
import { PLAN_BUILD_WORDS } from '../locale/index.ts'
import { factorOf } from './factor.ts'

/**
 * **Settings → «حساب» → «قواعد پلن»** (PLAN-3, D-836): the stop's buffer beyond its structure for each setup type, and K
 * of «ورود دور از سطح پلن» — all multiples of ATR(14, M5), never a price (R3). Saved by their own route (D-668's
 * pattern) through the category's «ذخیره».
 */
export function PlanBuildRulesBlock({ account }: BlockProps) {
  return account === null ? null : <Rules key={account.id} account={account} />
}

const FIELDS = ['stop_atr_sp2l_hundredths', 'stop_atr_blsh_hundredths', 'stop_atr_trend_hundredths', 'entry_far_atr_hundredths'] as const satisfies readonly (keyof PlanBuildRules)[]
const FAMILY_OF = { stop_atr_sp2l_hundredths: 'SP2L', stop_atr_blsh_hundredths: 'BLSH', stop_atr_trend_hundredths: 'TREND' } as const satisfies Record<string, SetupFamily>

function Rules({ account }: { account: Account }) {
  const stored = useResource((signal) => readGuardSettings(account.id, signal), [account.id])
  const words = useWords(PLAN_BUILD_WORDS).settings
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.error}</p>
  return stored.data === null ? null : <Loaded account={account} stored={stored.data} />
}

function Loaded({ account, stored }: { account: Account; stored: GuardSettings }) {
  const all = useWords(PLAN_BUILD_WORDS)
  const words = all.settings
  const errorText = useErrorText()
  const [texts, setTexts] = useState<Record<(typeof FIELDS)[number], string>>(() => ({
    stop_atr_sp2l_hundredths: formatScaled(stored.stop_atr_sp2l_hundredths, 100),
    stop_atr_blsh_hundredths: formatScaled(stored.stop_atr_blsh_hundredths, 100),
    stop_atr_trend_hundredths: formatScaled(stored.stop_atr_trend_hundredths, 100),
    entry_far_atr_hundredths: formatScaled(stored.entry_far_atr_hundredths, 100),
  }))
  const read = Object.fromEntries(FIELDS.map((field) => [field, factorOf(texts[field])])) as Record<(typeof FIELDS)[number], number | null>
  const valid = FIELDS.every((field) => read[field] !== null)
  const { dirty, markSaved } = useDirty(texts)

  useSettingsBlock('plan-build-rules', {
    dirty,
    valid,
    save: async () => {
      const { stop_atr_sp2l_hundredths: sp2l, stop_atr_blsh_hundredths: blsh, stop_atr_trend_hundredths: trend, entry_far_atr_hundredths: far } = read
      if (sp2l === null || blsh === null || trend === null || far === null) return { state: 'refused' }
      const sent = texts
      try {
        await savePlanBuildRules(account.id, { stop_atr_sp2l_hundredths: sp2l, stop_atr_blsh_hundredths: blsh, stop_atr_trend_hundredths: trend, entry_far_atr_hundredths: far })
        markSaved(sent)
        return { state: 'saved' }
      } catch (cause: unknown) {
        return { state: 'failed', reason: errorText(cause, words.error) }
      }
    },
  })

  const label = (field: (typeof FIELDS)[number]): string => (field === 'entry_far_atr_hundredths' ? words.entryFar : words.stop[FAMILY_OF[field]])
  return (
    <fieldset className={`${settings.section} ${settings.form}`} data-plan-build-rules>
      <legend className={settings.legend}>{words.title} <InfoHint text={all.atrHint} /></legend>
      {FIELDS.map((field) => (
        <Field key={field} label={label(field)} {...(read[field] === null ? { error: words.error } : {})}>
          {({ id, describedBy, invalid }) => (
            <TextInput
              id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" inputMode="decimal" value={texts[field]} data-plan-build-rule={field}
              onChange={(event) => { setTexts({ ...texts, [field]: event.target.value }) }}
            />
          )}
        </Field>
      ))}
    </fieldset>
  )
}
