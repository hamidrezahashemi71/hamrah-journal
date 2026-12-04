import { useRef, useState } from 'react'

import type { Account } from '../../../../shared/schemas/account.ts'
import type { VoiceSettings } from '../../../../shared/schemas/voice-settings.ts'
import { useErrorText, useWords } from '../../../app/locale/useWords.ts'
import { useResource } from '../../../app/useResource.ts'
import { Speaker, useToast } from '../../../design/index.ts'
import type { BlockProps } from '../CategoryForm.tsx'
import settings from '../Settings.module.css'
import { readVoices, saveVoice } from './api.ts'
import { VOICES_WORDS } from './locale/index.ts'
import { pressVoice, voiceTestFor } from './voicePress.ts'

/**
 * **Settings → the account → «اعلان‌ها»** (DESK-NOTIFY-1, D-1097; his ruling of 2026-11-23 15:25: "its speaker switch in
 * Settings → the account, and nowhere on a card") — one row, the fill's sound, on by default. Applied as pressed
 * (`instant`), outside the category's «ذخیره»: the switch is the account's, on the server (0084), because the chime must
 * come while the page is closed. The row keeps its name as its text, the speaker at its end (UI_DESIGN_SYSTEM §4 «A voice:
 * the speaker»). A failed write is an error toast and the face stays as it was. The signals' notice has no row here — its
 * switch is the signals box's (DESK-NOTIFY-1B). A press that turns a voice on plays its sound once, softly, as the test —
 * after the journal has said it is on, never in the simulator (item 6, D-1137; `voicePress.ts`).
 */
export function VoicesBlock({ account }: BlockProps) {
  return account === null ? null : <Voices key={account.id} account={account} />
}

function Voices({ account }: { account: Account }) {
  const words = useWords(VOICES_WORDS)
  const stored = useResource((signal) => readVoices(account.id, signal), [account.id])
  const [pressed, setPressed] = useState<VoiceSettings | null>(null)
  // One write at a time: a second press while the first is out would send the same value again, not its opposite.
  const writing = useRef(false)
  const say = useToast()
  const errorText = useErrorText()
  if (stored.error !== null) return <p className={settings.error} role="alert">{words.loadError}</p>
  const voices = pressed ?? stored.data
  if (voices === null) return null
  const on = voices.fill_sound === 1

  const press = async (): Promise<void> => {
    if (writing.current) return
    writing.current = true
    try {
      setPressed(await pressVoice(voices, 'fill_sound', (next) => saveVoice(account.id, 'fill_sound', next), voiceTestFor('fill_sound', account.account_type)))
    } catch (cause: unknown) {
      say({ key: 'voices-save', tone: 'error', text: errorText(cause, words.saveError) })
    } finally {
      writing.current = false
    }
  }

  return (
    <fieldset className={`${settings.section} ${settings.form}`} data-voices>
      <legend className={settings.legend}>{words.title}</legend>
      <div className={settings.voiceRow}>
        <span className={settings.voiceName}>{words.fill.label}</span>
        <Speaker on={on} label={words.fill.label} hint={on ? words.fill.on : words.fill.off} voice="fill_sound" onToggle={() => { void press() }} />
      </div>
    </fieldset>
  )
}
