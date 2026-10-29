import { useState, type FormEvent } from 'react'

import { TOKEN } from '../../../../shared/executor/protocol.ts'
import type { Account } from '../../../../shared/schemas/account.ts'
import { STALE_PLAN_MODES, type StalePlanMode } from '../../../../shared/schemas/exec-settings.ts'
import type { GuardSettings } from '../../../../shared/schemas/guard-settings.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Field, Select, TextInput } from '../../../design/index.ts'
import { readGuardSettings, saveExecRules } from '../../live-guard/api.ts'
import settings from '../../settings/Settings.module.css'
import { readExecutorAccount, saveExecutorToken, type ExecutorAccountView } from '../api.ts'
import { PLAN_EXECUTOR_WORDS } from '../locale/index.ts'

/**
 * **Settings → «حساب» → «اجرای پلن»** (EXEC-1 item 7, PLAN-SWEEP item 2): one account's switch «اجرای پلن از ژورنال»
 * (default OFF, E-7), what the day's first open does with yesterday's plans, a read-only line with the EA's last
 * heartbeat, and the token shared with it. The two settings are saved by their own route (D-668's pattern); the token
 * by its own, into `data/secrets/` — the page never sees it again, only its last four (C2).
 */
export function ExecRulesForm({ account }: { account: Account }) {
  const words = useWords(PLAN_EXECUTOR_WORDS).settings
  const stored = useResource((signal) => readGuardSettings(account.id, signal), [account.id])
  const view = useResource((signal) => readExecutorAccount(account.id, signal), [account.id])
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  return stored.data === null ? null : <Loaded account={account} stored={stored.data} view={view.data} reloadView={view.reload} />
}

function Loaded({ account, stored, view, reloadView }: { account: Account; stored: GuardSettings; view: ExecutorAccountView | null; reloadView: () => void }) {
  const words = useWords(PLAN_EXECUTOR_WORDS).settings
  const [enabled, setEnabled] = useState<0 | 1>(stored.executor_enabled)
  const [mode, setMode] = useState<StalePlanMode>(stored.stale_plans)
  const [said, setSaid] = useState<'saving' | 'saved' | 'failed' | null>(null)
  const [token, setToken] = useState('')
  const [tokenSaid, setTokenSaid] = useState<'saved' | 'refused' | null>(null)

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    setSaid('saving')
    try {
      await saveExecRules(account.id, { executor_enabled: enabled, stale_plans: mode })
      setSaid('saved')
    } catch {
      // Nothing is cleared: what he chose stays chosen.
      setSaid('failed')
    }
  }
  async function saveToken(): Promise<void> {
    if (!TOKEN.test(token)) return void setTokenSaid('refused')
    try {
      await saveExecutorToken(token)
      setToken('')
      setTokenSaid('saved')
      reloadView()
    } catch {
      setTokenSaid('refused')
    }
  }
  const beat = view?.heartbeat ?? null
  return (
    <form className={settings.form} noValidate data-exec-rules-form onSubmit={(event) => { void save(event) }}>
      <fieldset className={settings.form} data-exec-rules>
        <legend className={settings.legend}>{words.title}</legend>
        <p className={settings.intro}>{words.intro}</p>
        <label className={settings.tick}>
          <input type="checkbox" checked={enabled === 1} data-exec-rule="executor_enabled"
            onChange={(event) => { setEnabled(event.target.checked ? 1 : 0); setSaid(null) }} />
          <span>{words.switch}</span>
        </label>
        <p className={settings.tickHint}>{words.switchHint}</p>
        <p className={settings.intro} role="status" data-exec-heartbeat={beat === null ? 'none' : beat.mode}>
          {beat === null ? words.heartbeatNone : words.heartbeat(beat.mode, beat.enabled, beat.version, Math.round(beat.age_ms / 1000))}
        </p>
        <Field label={words.sweep}>
          {({ id }) => (
            <Select id={id} value={mode} data-exec-rule="stale_plans"
              onChange={(event) => { const next = STALE_PLAN_MODES.find((one) => one === event.target.value); if (next !== undefined) { setMode(next); setSaid(null) } }}>
              {STALE_PLAN_MODES.map((one) => <option key={one} value={one}>{words.sweepOptions[one]}</option>)}
            </Select>
          )}
        </Field>
      </fieldset>
      <div className={settings.inline}>
        <Button type="submit" variant="primary" disabled={said === 'saving'} data-exec-rules-save>{said === 'saving' ? words.saving : words.save}</Button>
      </div>
      {said === 'saved' && <p className={settings.intro} role="status" data-exec-rules-said="saved">{words.saved}</p>}
      {said === 'failed' && <p className={settings.error} role="alert" data-exec-rules-said="failed">{words.saveError}</p>}
      <Field label={words.token} {...(view?.token.set === true ? { note: words.tokenSet(view.token.last4) } : { hint: words.tokenHint })} {...(tokenSaid === 'refused' ? { error: words.tokenError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" type="password" autoComplete="off" value={token} data-exec-token
            onChange={(event) => { setToken(event.target.value.trim()); setTokenSaid(null) }} />
        )}
      </Field>
      <div className={settings.inline}>
        <Button type="button" variant="secondary" disabled={token === ''} data-exec-token-save onClick={() => { void saveToken() }}>{words.tokenSave}</Button>
      </div>
      {tokenSaid === 'saved' && <p className={settings.intro} role="status" data-exec-token-said="saved">{words.tokenSaved}</p>}
    </form>
  )
}
