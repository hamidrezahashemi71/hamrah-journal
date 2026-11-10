import { useState } from 'react'

import type { Account } from '../../../../shared/schemas/account.ts'
import type { GuardSettings } from '../../../../shared/schemas/guard-settings.ts'
import { IdentityTextSchema } from '../../../../shared/schemas/identity-settings.ts'
import { localDay } from '../../../../shared/time.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Field, TextInput } from '../../../design/index.ts'
import { readGuardSettings } from '../../live-guard/api.ts'
import { useDirty, useSettingsBlock, type BlockProps } from '../../settings/CategoryForm.tsx'
import settings from '../../settings/Settings.module.css'
import { saveIdentity } from '../api.ts'
import { ROUTINE_WORDS } from '../locale/index.ts'

/**
 * **Settings → «حساب» → «هویت و چالش»** (SMB7-C, S6, S7; the owner's rulings R2, R3): one sentence of who he is as a
 * trader — shown at the start of «آیین پیش‌بازار» and atop «آمار», an invitation in both places while it is empty, never
 * a block — and the 30-day one-setup challenge's switch, off until he turns it on; on, it starts the day he saves. Per
 * account, beside the setup list the challenge reads. Saved by its own route (D-668's pattern) through the category's
 * «ذخیره».
 */
export function IdentityBlock({ account }: BlockProps) {
  return account === null ? null : <Identity key={account.id} account={account} />
}

function Identity({ account }: { account: Account }) {
  const stored = useResource((signal) => readGuardSettings(account.id, signal), [account.id])
  const words = useWords(ROUTINE_WORDS).settings
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.identityError}</p>
  return stored.data === null ? null : <Loaded account={account} stored={stored.data} />
}

/** The box as the table takes it: empty is "not written", anything else must be one sentence (0062's CHECK). */
export const identityOf = (text: string): { readonly ok: true; readonly value: string | null } | { readonly ok: false } => {
  const trimmed = text.trim()
  if (trimmed === '') return { ok: true, value: null }
  return IdentityTextSchema.safeParse(trimmed).success ? { ok: true, value: trimmed } : { ok: false }
}

/** The challenge's start after a save: kept while it stays on, today when he turns it on, none when he turns it off. */
export const challengeFromOf = (on: boolean, stored: string | null, today: string): string | null => (on ? (stored ?? today) : null)

function Loaded({ account, stored }: { account: Account; stored: GuardSettings }) {
  const words = useWords(ROUTINE_WORDS).settings
  const errorText = useErrorText()
  const [form, setForm] = useState(() => ({ text: stored.identity_text ?? '', on: stored.setup_challenge_from !== null }))
  const read = identityOf(form.text)
  const { dirty, markSaved } = useDirty(form)

  useSettingsBlock('identity', {
    dirty,
    valid: read.ok,
    save: async () => {
      if (!read.ok) return { state: 'refused' }
      const sent = form
      try {
        await saveIdentity(account.id, { identity_text: read.value, setup_challenge_from: challengeFromOf(form.on, stored.setup_challenge_from, localDay()) })
        markSaved(sent)
        return { state: 'saved' }
      } catch (cause: unknown) {
        return { state: 'failed', reason: errorText(cause, words.identityError) }
      }
    },
  })

  const note = !form.on ? null : stored.allowed_setups === null ? words.noList : stored.setup_challenge_from === null ? words.challengeStarts : words.challengeFrom(stored.setup_challenge_from)
  return (
    <fieldset className={`${settings.section} ${settings.form}`} data-identity-settings>
      <legend className={settings.legend}>{words.title}</legend>
      <Field label={words.identity} hint={words.identityHint} {...(read.ok ? {} : { error: words.identityError })}>
        {({ id, describedBy, invalid }) => (
          <TextInput id={id} aria-describedby={describedBy} invalid={invalid} value={form.text} data-identity="identity_text"
            onChange={(event) => { setForm({ ...form, text: event.target.value }) }} />
        )}
      </Field>
      <label className={settings.tick}>
        <input type="checkbox" checked={form.on} data-identity="setup_challenge_from" onChange={(event) => { setForm({ ...form, on: event.target.checked }) }} />
        <span>{words.challenge}</span>
      </label>
      {note === null ? null : <p className={settings.tickHint} data-identity-challenge-note>{note}</p>}
    </fieldset>
  )
}
