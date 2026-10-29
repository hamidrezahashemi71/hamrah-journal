import { useState } from 'react'

import { AI_BUDGET_BOUNDS, AiModelSchema } from '../../../../shared/schemas/ai-settings.ts'
import type { Account } from '../../../../shared/schemas/account.ts'
import type { GuardSettings } from '../../../../shared/schemas/guard-settings.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, InfoHint, TextInput } from '../../../design/index.ts'
import { readGuardSettings } from '../../live-guard/api.ts'
import { useDirty, useSettingsBlock, type BlockProps } from '../../settings/CategoryForm.tsx'
import settings from '../../settings/Settings.module.css'
import { saveAiRules } from '../api.ts'
import { AI_CHAT_WORDS } from '../locale/index.ts'

/**
 * **Settings → «گفت‌وگو»** (AI-1A, D-796; its own category since UX-6B, D-819): one account's model, daily budget and
 * time gates, saved by their own route (D-668's pattern) through the category's «ذخیره». The key is a connection, in
 * «اتصال‌ها» (`AiKeyBlock`).
 */
export function AiRulesBlock({ account }: BlockProps) {
  return account === null ? null : <AiRules key={account.id} account={account} />
}

function AiRules({ account }: { account: Account }) {
  const words = useWords(AI_CHAT_WORDS).settings
  const stored = useResource((signal) => readGuardSettings(account.id, signal), [account.id])
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  return stored.data === null ? null : <Loaded account={account} stored={stored.data} />
}

function Loaded({ account, stored }: { account: Account; stored: GuardSettings }) {
  const words = useWords(AI_CHAT_WORDS).settings
  const errorText = useErrorText()
  const [model, setModel] = useState(stored.ai_model)
  const [budget, setBudget] = useState(String(stored.ai_daily_budget_tokens))
  const [gates, setGates] = useState<0 | 1>(stored.ai_time_gates)
  const budgetNumber = /^\d{1,7}$/.test(budget) ? Number(budget) : null
  const budgetOk = budgetNumber !== null && budgetNumber >= AI_BUDGET_BOUNDS.min && budgetNumber <= AI_BUDGET_BOUNDS.max
  const modelOk = AiModelSchema.safeParse(model).success
  const { dirty, markSaved } = useDirty({ model, budget, gates })

  useSettingsBlock('ai-rules', {
    dirty,
    valid: budgetOk && modelOk,
    save: async () => {
      if (!budgetOk || !modelOk || budgetNumber === null) return { state: 'refused' }
      const sent = { model, budget, gates }
      try {
        await saveAiRules(account.id, { ai_model: model.trim(), ai_daily_budget_tokens: budgetNumber, ai_time_gates: gates })
        markSaved(sent)
        return { state: 'saved' }
      } catch (cause: unknown) {
        // Nothing is cleared: what he chose stays chosen.
        return { state: 'failed', reason: errorText(cause, words.saveError) }
      }
    },
  })

  return (
    <fieldset className={`${settings.section} ${settings.form}`} data-ai-rules>
      <legend className={settings.legend}>{words.title}</legend>
      <Field label={words.model}>
        {({ id }) => <TextInput id={id} dir="ltr" value={model} invalid={!modelOk} data-ai-rule="ai_model" onChange={(event) => { setModel(event.target.value) }} />}
      </Field>
      <Field label={words.budget}>
        {({ id }) => <TextInput id={id} dir="ltr" inputMode="numeric" value={budget} invalid={!budgetOk} data-ai-rule="ai_daily_budget_tokens" onChange={(event) => { setBudget(event.target.value.trim()) }} />}
      </Field>
      <span className={settings.tickRow}>
        <label className={settings.tick}>
          <input type="checkbox" checked={gates === 1} data-ai-rule="ai_time_gates" onChange={(event) => { setGates(event.target.checked ? 1 : 0) }} />
          <span>{words.gates}</span>
        </label>
        <InfoHint text={words.gatesHint} />
      </span>
    </fieldset>
  )
}
