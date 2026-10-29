import { useState, type FormEvent } from 'react'

import type { AiKeyStatus } from '../../../../shared/ai/key.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Button, Field, TextInput, useToast } from '../../../design/index.ts'
import settings from '../../settings/Settings.module.css'
import { readAiKey, saveAiKey } from '../api.ts'
import { AI_CHAT_WORDS } from '../locale/index.ts'
import { keyInputOf, keyRefusalText, type KeyRefusal } from './key-save.ts'

/**
 * **Settings → «اتصال‌ها» → the Claude key** (AI-1A, D-795; moved here by UX-6B, D-820): the journal's one key, typed
 * here only, masked, and never shown again — after a save the page holds its last four and its expiry, nothing more.
 * Its own button, its own route: the key never rides in any other write (C2, `key-not-in-client.test.ts`).
 */
export function AiKeyBlock() {
  const key = useResource((signal) => readAiKey(signal), [])
  return key.data === null ? null : <Loaded keyStatus={key.data} reloadKey={key.reload} />
}

function Loaded({ keyStatus, reloadKey }: { keyStatus: AiKeyStatus; reloadKey: () => void }) {
  const words = useWords(AI_CHAT_WORDS).settings
  const say = useToast()
  const [replacing, setReplacing] = useState(false)
  const [key, setKey] = useState('')
  const [expires, setExpires] = useState('')
  const [refused, setRefused] = useState<KeyRefusal | null>(null)
  /** The PUT's own answer, shown at once — the last four never wait on a second read (AI-1B item 00). */
  const [savedStatus, setSavedStatus] = useState<AiKeyStatus | null>(null)
  const keyNow = savedStatus ?? keyStatus

  async function saveKey(event: FormEvent): Promise<void> {
    event.preventDefault()
    const checked = keyInputOf(key, expires)
    if (!checked.ok) return void setRefused(checked.refused)
    const outcome = await saveAiKey(checked.input)
    // Refused: what he typed stays typed, and the line names what failed.
    if (outcome.state !== 'saved') return void setRefused(outcome)
    // The key leaves the page the moment it is saved: show-once.
    setKey('')
    setExpires('')
    setReplacing(false)
    setSavedStatus(outcome.status)
    setRefused(null)
    say({ key: 'ai-key', tone: 'success', text: words.keySaved })
    reloadKey()
  }
  const showKeyField = !keyNow.set || replacing
  const keyError = refused === null ? null : keyRefusalText(refused, words)

  return (
    <form className={`${settings.section} ${settings.form}`} noValidate aria-label={words.keyTitle} data-ai-key-form onSubmit={(event) => { void saveKey(event) }}>
      <h3 className={settings.legend}>{words.keyTitle}</h3>
      <p className={settings.intro}>{words.intro}</p>
      {keyNow.set && !replacing && (
        <p className={settings.intro} role="status" data-ai-key="set">
          {words.keySet(keyNow.last4, keyNow.expires_on)}{' '}
          <Button size="sm" variant="ghost" type="button" onClick={() => { setReplacing(true); setRefused(null) }} data-ai-key-replace>{words.replace}</Button>
        </p>
      )}
      {!keyNow.set && <p className={settings.intro} data-ai-key="none">{words.keyNone}</p>}
      {showKeyField && (
        <>
          <Field label={words.key} note={words.keyHint} {...(keyError === null ? {} : { error: keyError })}>
            {({ id, describedBy, invalid }) => (
              <TextInput id={id} aria-describedby={describedBy} invalid={invalid} dir="ltr" type="password" autoComplete="off" value={key} data-ai-key-input
                onChange={(event) => { setKey(event.target.value.trim()); setRefused(null) }} />
            )}
          </Field>
          <Field label={words.expiresOn}>
            {({ id }) => <TextInput id={id} dir="ltr" type="date" value={expires} data-ai-key-expires onChange={(event) => { setExpires(event.target.value); setRefused(null) }} />}
          </Field>
          <div className={settings.inline}>
            <Button type="submit" variant="secondary" disabled={key === '' || expires === ''} data-ai-key-save>{words.keySave}</Button>
          </div>
        </>
      )}
    </form>
  )
}
