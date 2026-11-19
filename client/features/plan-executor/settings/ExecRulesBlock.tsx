import { useState } from 'react'

import type { Account } from '../../../../shared/schemas/account.ts'
import { PLAN_LAPSE_MINUTES } from '../../../../shared/schemas/exec-settings.ts'
import type { GuardSettings } from '../../../../shared/schemas/guard-settings.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, TextInput } from '../../../design/index.ts'
import { readGuardSettings, saveExecRules } from '../../live-guard/api.ts'
import { useDirty, useSettingsBlock, type BlockProps } from '../../settings/CategoryForm.tsx'
import settings from '../../settings/Settings.module.css'
import { PLAN_EXECUTOR_WORDS } from '../locale/index.ts'

/**
 * **Settings → «حساب» → «اجرای پلن»** (EXEC-1 item 7; UX-11 item 14): one account's switch «اجرای پلن از ژورنال» (default
 * OFF, E-7) and the minutes a plan never sent stays open after it was written, last edited or triggered (the lapse
 * rule's (ii), his ruling: 60; it replaced the morning sweep's «پلن‌های باز دیروز», D-1030) — saved by their own route
 * (D-668's pattern), through the category's «ذخیره» since UX-6B. The EA's heartbeat and the shared token are a
 * connection, in «اتصال‌ها» (`ExecutorTokenBlock`; owner's ruling 2026-10-29, D-820).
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

/** Whole minutes from 15 to 720, as digits — the table's own span (`plan_lapse_minutes_is_a_span`); null otherwise. */
export function lapseMinutesOf(text: string): number | null {
  if (!/^\d{1,3}$/.test(text.trim())) return null
  const minutes = Number(text.trim())
  return minutes >= PLAN_LAPSE_MINUTES.min && minutes <= PLAN_LAPSE_MINUTES.max ? minutes : null
}

function Loaded({ account, stored }: { account: Account; stored: GuardSettings }) {
  const words = useWords(PLAN_EXECUTOR_WORDS).settings
  const errorText = useErrorText()
  const [enabled, setEnabled] = useState<0 | 1>(stored.executor_enabled)
  const [lapse, setLapse] = useState(String(stored.plan_lapse_minutes))
  const { dirty, markSaved } = useDirty({ enabled, lapse })
  const minutes = lapseMinutesOf(lapse)

  useSettingsBlock('exec-rules', {
    dirty,
    valid: minutes !== null,
    save: async () => {
      const sent = { enabled, lapse }
      if (minutes === null) return { state: 'failed', reason: words.lapseError }
      try {
        await saveExecRules(account.id, { executor_enabled: enabled, plan_lapse_minutes: minutes })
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
      <Field label={words.lapse} note={words.lapseNote} {...(minutes === null ? { error: words.lapseError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} aria-invalid={invalid} dir="ltr" inputMode="numeric" autoComplete="off"
            value={lapse} data-exec-rule="plan_lapse_minutes" onChange={(event) => { setLapse(event.target.value) }} />
        )}
      </Field>
    </fieldset>
  )
}
