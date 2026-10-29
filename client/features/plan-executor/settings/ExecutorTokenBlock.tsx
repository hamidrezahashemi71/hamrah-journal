import { useState, type FormEvent } from 'react'

import { TOKEN } from '../../../../shared/executor/protocol.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Field, TextInput, useToast } from '../../../design/index.ts'
import type { BlockProps } from '../../settings/CategoryForm.tsx'
import settings from '../../settings/Settings.module.css'
import { readExecutorAccount, saveExecutorToken } from '../api.ts'
import { PLAN_EXECUTOR_WORDS } from '../locale/index.ts'

/**
 * **Settings → «اتصال‌ها» → the plan executor** (EXEC-1 item 7; moved here by UX-6B, owner's ruling 2026-10-29, D-820):
 * a read-only line with the EA's last heartbeat for the account on the page, and the token shared with it — saved by
 * its own button into `data/secrets/`, never in any other write. The page never sees it again, only its last four (C2):
 * the box empties the moment it is saved.
 */
export function ExecutorTokenBlock({ account }: BlockProps) {
  const words = useWords(PLAN_EXECUTOR_WORDS).settings
  const say = useToast()
  const errorText = useErrorText()
  const accountId = account?.id ?? null
  const view = useResource((signal) => (accountId === null ? Promise.resolve(null) : readExecutorAccount(accountId, signal)), [accountId])
  const [token, setToken] = useState('')
  const [refused, setRefused] = useState(false)

  async function saveToken(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!TOKEN.test(token)) return void setRefused(true)
    try {
      await saveExecutorToken(token)
      setToken('')
      say({ key: 'executor-token', tone: 'success', text: words.tokenSaved })
      view.reload()
    } catch (cause: unknown) {
      // The server's own sentence: the token's format was already checked above, so this is not a refusal of it.
      say({ key: 'executor-token', tone: 'error', text: errorText(cause, words.tokenError) })
    }
  }

  const beat = view.data?.heartbeat ?? null
  const set = view.data?.token.set === true ? view.data.token : null
  return (
    <form className={`${settings.section} ${settings.form}`} noValidate aria-label={words.tokenTitle} data-executor-token onSubmit={(event) => { void saveToken(event) }}>
      <h3 className={settings.legend}>{words.tokenTitle}</h3>
      {accountId !== null && (
        <p className={settings.intro} role="status" data-exec-heartbeat={beat === null ? 'none' : beat.mode}>
          {beat === null ? words.heartbeatNone : words.heartbeat(beat.mode, beat.enabled, beat.version, Math.round(beat.age_ms / 1000))}
        </p>
      )}
      <Field label={words.token} {...(set !== null ? { note: words.tokenSet(set.last4) } : { hint: words.tokenHint })} {...(refused ? { error: words.tokenError } : {})}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" type="password" autoComplete="off" value={token} data-exec-token
            onChange={(event) => { setToken(event.target.value.trim()); setRefused(false) }} />
        )}
      </Field>
      <div className={settings.inline}>
        <Button type="submit" variant="secondary" disabled={token === ''} data-exec-token-save>{words.tokenSave}</Button>
      </div>
    </form>
  )
}
