import { useState, type FormEvent } from 'react'

import type { AiKeyStatus } from '../../../../shared/ai/key.ts'
import { AI_BUDGET_BOUNDS, AiModelSchema } from '../../../../shared/schemas/ai-settings.ts'
import type { Account } from '../../../../shared/schemas/account.ts'
import type { GuardSettings } from '../../../../shared/schemas/guard-settings.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Field, InfoHint, TextInput } from '../../../design/index.ts'
import { readGuardSettings } from '../../live-guard/api.ts'
import settings from '../../settings/Settings.module.css'
import { readAiKey, saveAiKey, saveAiRules } from '../api.ts'
import { AI_CHAT_WORDS } from '../locale/index.ts'
import { keyInputOf, keyRefusalText, type KeyRefusal } from './key-save.ts'

/**
 * **Settings → «حساب» → «گفت‌وگو (Claude)»** (AI-1A, D-795, D-796): the key — the journal's one, typed here only, masked,
 * and never shown again: after a save the page holds its last four and its expiry, nothing more — and this account's
 * model, daily budget and time gates, saved by their own route (D-668's pattern).
 */
export function AiRulesForm({ account }: { account: Account }) {
  const words = useWords(AI_CHAT_WORDS).settings
  const stored = useResource((signal) => readGuardSettings(account.id, signal), [account.id])
  const key = useResource((signal) => readAiKey(signal), [])
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  return stored.data === null ? null : <Loaded account={account} stored={stored.data} keyStatus={key.data} reloadKey={key.reload} />
}

function Loaded({ account, stored, keyStatus, reloadKey }: { account: Account; stored: GuardSettings; keyStatus: AiKeyStatus | null; reloadKey: () => void }) {
  const words = useWords(AI_CHAT_WORDS).settings
  const [model, setModel] = useState(stored.ai_model)
  const [budget, setBudget] = useState(String(stored.ai_daily_budget_tokens))
  const [gates, setGates] = useState<0 | 1>(stored.ai_time_gates)
  const [said, setSaid] = useState<'saving' | 'saved' | 'failed' | null>(null)
  const [replacing, setReplacing] = useState(false)
  const [key, setKey] = useState('')
  const [expires, setExpires] = useState('')
  const [keySaid, setKeySaid] = useState<'saved' | KeyRefusal | null>(null)
  /** The PUT's own answer, shown at once — the last four never wait on a second read (AI-1B item 00). */
  const [savedStatus, setSavedStatus] = useState<AiKeyStatus | null>(null)
  const keyNow = savedStatus ?? keyStatus
  const budgetNumber = /^\d{1,7}$/.test(budget) ? Number(budget) : null
  const budgetOk = budgetNumber !== null && budgetNumber >= AI_BUDGET_BOUNDS.min && budgetNumber <= AI_BUDGET_BOUNDS.max
  const modelOk = AiModelSchema.safeParse(model).success

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!budgetOk || !modelOk || budgetNumber === null) return void setSaid('failed')
    setSaid('saving')
    try {
      await saveAiRules(account.id, { ai_model: model.trim(), ai_daily_budget_tokens: budgetNumber, ai_time_gates: gates })
      setSaid('saved')
    } catch {
      // Nothing is cleared: what he chose stays chosen.
      setSaid('failed')
    }
  }
  async function saveKey(): Promise<void> {
    const checked = keyInputOf(key, expires)
    if (!checked.ok) return void setKeySaid(checked.refused)
    const outcome = await saveAiKey(checked.input)
    // Refused: what he typed stays typed, and the line names what failed.
    if (outcome.state !== 'saved') return void setKeySaid(outcome)
    // The key leaves the page the moment it is saved: show-once.
    setKey('')
    setExpires('')
    setReplacing(false)
    setSavedStatus(outcome.status)
    setKeySaid('saved')
    reloadKey()
  }
  const showKeyField = keyNow !== null && (!keyNow.set || replacing)
  const keyError = keySaid === null || keySaid === 'saved' ? null : keyRefusalText(keySaid, words)

  return (
    <form className={settings.form} noValidate data-ai-rules-form onSubmit={(event) => { void save(event) }}>
      <fieldset className={settings.form} data-ai-rules>
        <legend className={settings.legend}>{words.title}</legend>
        <p className={settings.intro}>{words.intro}</p>
        {keyNow !== null && keyNow.set && !replacing && (
          <p className={settings.intro} role="status" data-ai-key="set">
            {words.keySet(keyNow.last4, keyNow.expires_on)}{' '}
            <Button size="sm" variant="ghost" type="button" onClick={() => { setReplacing(true); setKeySaid(null) }} data-ai-key-replace>{words.replace}</Button>
          </p>
        )}
        {keyNow !== null && !keyNow.set && <p className={settings.intro} data-ai-key="none">{words.keyNone}</p>}
        {showKeyField && (
          <>
            <Field label={words.key} note={words.keyHint} {...(keyError === null ? {} : { error: keyError })}>
              {({ id, describedBy, invalid }) => (
                <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" type="password" autoComplete="off" value={key} data-ai-key-input
                  onChange={(event) => { setKey(event.target.value.trim()); setKeySaid(null) }} />
              )}
            </Field>
            <Field label={words.expiresOn}>
              {({ id }) => <TextInput id={id} dir="ltr" type="date" value={expires} data-ai-key-expires onChange={(event) => { setExpires(event.target.value); setKeySaid(null) }} />}
            </Field>
            <div className={settings.inline}>
              <Button type="button" variant="secondary" disabled={key === '' || expires === ''} data-ai-key-save onClick={() => { void saveKey() }}>{words.keySave}</Button>
            </div>
          </>
        )}
        {keySaid === 'saved' && <p className={settings.intro} role="status" data-ai-key-said="saved">{words.keySaved}</p>}
        <Field label={words.model}>
          {({ id }) => <TextInput id={id} dir="ltr" value={model} invalid={!modelOk} data-ai-rule="ai_model" onChange={(event) => { setModel(event.target.value); setSaid(null) }} />}
        </Field>
        <Field label={words.budget}>
          {({ id }) => <TextInput id={id} dir="ltr" inputMode="numeric" value={budget} invalid={!budgetOk} data-ai-rule="ai_daily_budget_tokens" onChange={(event) => { setBudget(event.target.value.trim()); setSaid(null) }} />}
        </Field>
        <span className={settings.tickRow}>
          <label className={settings.tick}>
            <input type="checkbox" checked={gates === 1} data-ai-rule="ai_time_gates" onChange={(event) => { setGates(event.target.checked ? 1 : 0); setSaid(null) }} />
            <span>{words.gates}</span>
          </label>
          <InfoHint text={words.gatesHint} />
        </span>
      </fieldset>
      <div className={settings.inline}>
        <Button type="submit" variant="primary" disabled={said === 'saving'} data-ai-rules-save>{said === 'saving' ? words.saving : words.save}</Button>
      </div>
      {said === 'saved' && <p className={settings.intro} role="status" data-ai-rules-said="saved">{words.saved}</p>}
      {said === 'failed' && <p className={settings.error} role="alert" data-ai-rules-said="failed">{words.saveError}</p>}
    </form>
  )
}
