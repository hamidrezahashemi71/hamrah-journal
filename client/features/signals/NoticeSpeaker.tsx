import { useRef, useState } from 'react'

import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { Speaker, useToast } from '../../design/index.ts'
import { setSignalNotice } from './api.ts'
import { SIGNALS_WORDS } from './locale/index.ts'

/**
 * **The signals box's speaker** (DESK-NOTIFY-1 part A, D-1136; his ruling of 2026-11-23 15:23: one press in the box's head, off
 * by default) — whether each NEW signal of today raises the journal's window in the screen's corner. Today's box only; the
 * switch is the account's, on the server (`signal_notice`, 0084), because the window must come with the page closed; no
 * Settings row (scope-warden's cut 1). A press writes it at once (`PUT …/voices`, on the write bus, so the day's view reads it
 * again); his press shows meanwhile. A failed write is an error toast and the face stays as it was. The signal's window has no
 * sound, so turning this on plays nothing (item 6's test is a sound's).
 */
export function NoticeSpeaker({ accountId, stored }: { accountId: string; stored: boolean }) {
  const words = useWords(SIGNALS_WORDS).notice
  const say = useToast()
  const errorText = useErrorText()
  // His press, over the view it was made on: the view read again after the write takes over once it says something new.
  const [pressed, setPressed] = useState<{ readonly over: boolean; readonly on: boolean } | null>(null)
  const writing = useRef(false)
  const on = pressed !== null && pressed.over === stored ? pressed.on : stored

  const press = async (): Promise<void> => {
    if (writing.current) return
    writing.current = true
    try {
      const voices = await setSignalNotice(accountId, !on)
      setPressed({ over: stored, on: voices.signal_notice === 1 })
    } catch (cause: unknown) {
      say({ key: 'signals-notice', tone: 'error', text: errorText(cause, words.saveError) })
    } finally {
      writing.current = false
    }
  }

  return <Speaker on={on} label={words.label} hint={on ? words.on : words.off} voice="signal_notice" onToggle={() => { void press() }} />
}
