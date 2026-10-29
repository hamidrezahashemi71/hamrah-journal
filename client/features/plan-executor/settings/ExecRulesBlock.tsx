import { useState } from 'react'

import type { Account } from '../../../../shared/schemas/account.ts'
import { STALE_PLAN_MODES, type StalePlanMode } from '../../../../shared/schemas/exec-settings.ts'
import type { GuardSettings } from '../../../../shared/schemas/guard-settings.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, Select } from '../../../design/index.ts'
import { readGuardSettings, saveExecRules } from '../../live-guard/api.ts'
import { useDirty, useSettingsBlock, type BlockProps } from '../../settings/CategoryForm.tsx'
import settings from '../../settings/Settings.module.css'
import { PLAN_EXECUTOR_WORDS } from '../locale/index.ts'

/**
 * **Settings → «حساب» → «اجرای پلن»** (EXEC-1 item 7, PLAN-SWEEP item 2): one account's switch «اجرای پلن از ژورنال»
 * (default OFF, E-7) and what the day's first open does with yesterday's plans — saved by their own route (D-668's
 * pattern), through the category's «ذخیره» since UX-6B. The EA's heartbeat and the shared token are a connection, in
 * «اتصال‌ها» (`ExecutorTokenBlock`; owner's ruling 2026-10-29, D-820).
 */
export function ExecRulesBlock({ account }: BlockProps) {
  return account === null ? null : <ExecRules key={account.id} account={account} />
}

function ExecRules({ account }: { account: Account }) {
  const words = useWords(PLAN_EXECUTOR_WORDS).settings
  const stored = useResource((signal) => readGuardSettings(account.id, signal), [account.id])
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  return stored.data === null ? null : <Loaded account={account} stored={stored.data} />
}

function Loaded({ account, stored }: { account: Account; stored: GuardSettings }) {
  const words = useWords(PLAN_EXECUTOR_WORDS).settings
  const errorText = useErrorText()
  const [enabled, setEnabled] = useState<0 | 1>(stored.executor_enabled)
  const [mode, setMode] = useState<StalePlanMode>(stored.stale_plans)
  const { dirty, markSaved } = useDirty({ enabled, mode })

  useSettingsBlock('exec-rules', {
    dirty,
    valid: true,
    save: async () => {
      const sent = { enabled, mode }
      try {
        await saveExecRules(account.id, { executor_enabled: enabled, stale_plans: mode })
        markSaved(sent)
        return { state: 'saved' }
      } catch (cause: unknown) {
        // Nothing is cleared: what he chose stays chosen.
        return { state: 'failed', reason: errorText(cause, words.saveError) }
      }
    },
  })

  return (
    <fieldset className={`${settings.section} ${settings.form}`} data-exec-rules>
      <legend className={settings.legend}>{words.title}</legend>
      <p className={settings.intro}>{words.intro}</p>
      <label className={settings.tick}>
        <input type="checkbox" checked={enabled === 1} data-exec-rule="executor_enabled" onChange={(event) => { setEnabled(event.target.checked ? 1 : 0) }} />
        <span>{words.switch}</span>
      </label>
      <p className={settings.tickHint}>{words.switchHint}</p>
      <Field label={words.sweep}>
        {({ id }) => (
          <Select id={id} value={mode} data-exec-rule="stale_plans"
            onChange={(event) => { const next = STALE_PLAN_MODES.find((one) => one === event.target.value); if (next !== undefined) setMode(next) }}>
            {STALE_PLAN_MODES.map((one) => <option key={one} value={one}>{words.sweepOptions[one]}</option>)}
          </Select>
        )}
      </Field>
    </fieldset>
  )
}
