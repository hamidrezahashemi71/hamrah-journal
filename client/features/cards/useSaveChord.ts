import { useEffect, useEffectEvent, useRef, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'

import { chordSaves, isSaveChord } from './keymap.ts'

/**
 * **`Ctrl`/`Cmd`+`Enter` saves the card — wherever the focus is in its dialog** (UX rule 2; DS S3; UX-12 item 1, D-1091).
 *
 * Two ways in, one save:
 *
 * - **On the form** (D-053): the caret is in the body textarea, because he types the note and then saves, and keydown
 *   bubbles *up*. A handler on the submit button would only fire when the button already had focus — which is precisely
 *   when the chord is not needed. Bare `Enter` does nothing — it is a newline in the body (see `isSaveChord`).
 * - **On the window, for the life of the form** (UX-12 item 1): the chord pressed with the focus outside the form but in
 *   its dialog — after a click on the form's ground, a read-out or the dialog's title, the focus sits on the page's body,
 *   and the page's own keymap stands aside while a dialog is open, so the chord did nothing. `chordSaves` decides: not
 *   already taken by the form, not a held key repeating, and the form's dialog the topmost open one — a discard question
 *   or a picture stacked over it keeps its keys. `useEffectEvent`, as `useCardKeymap`: one listener, never re-added.
 *
 * Both prevent the key's own effect, so the chord never inserts a line; both reach `handleSubmit`, whose `inFlight`
 * refuses a second save while the first is on its way (D-135).
 */
export function useSaveChord(): { form: RefObject<HTMLFormElement | null>; onKeyDown: (event: ReactKeyboardEvent<HTMLFormElement>) => void } {
  const form = useRef<HTMLFormElement>(null)

  const onWindowKey = useEffectEvent((event: KeyboardEvent) => {
    const own = form.current
    if (own === null) return
    const open = document.querySelectorAll('dialog[open]')
    const ownIsTopmost = open.length > 0 && open[open.length - 1] === own.closest('dialog')
    if (!chordSaves({ chord: event, taken: event.defaultPrevented, repeat: event.repeat, ownIsTopmost })) return
    event.preventDefault()
    saveByChord(own)
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => { onWindowKey(event) }
    window.addEventListener('keydown', listener)
    return () => { window.removeEventListener('keydown', listener) }
  }, [])

  return {
    form,
    onKeyDown: (event) => {
      if (!isSaveChord(event)) return
      event.preventDefault()
      // A held chord repeats; one press is one save (D-135).
      if (event.repeat) return
      saveByChord(event.currentTarget)
    },
  }
}

/**
 * **Leave the box first, exactly as a click on the Save button does** (11d).
 *
 * A click moves focus off the field, so every `onBlur` has run and committed before the save reads the form. The chord
 * never leaves the box. `data-integrity-reviewer` found what that cost: money typed into Risk amount settles on leaving it
 * (`settleMoneyRequest`), so `159.99` saved by the chord stored 1.60% beside the 0.15 lot sized from the typed amount — a
 * size that does not hold the percentage recorded next to it — while a click saved 0.16.
 *
 * `flushSync` commits whatever the blur changed before `requestSubmit` reads it; React reads the form's current handlers
 * at dispatch, so the save sees the settled form. Focus goes back afterwards, so a refused save leaves the caret where he
 * left it. `requestSubmit()` rather than calling the handler: it runs native constraint validation first, so a `required`
 * field that is empty is reported exactly as it is when the button is clicked.
 *
 * The fast plan's `Enter` in a box is the same press (FAST-PLAN-1, D-1213).
 */
export function saveByChord(form: HTMLFormElement): void {
  const active = document.activeElement
  if (active instanceof HTMLElement && form.contains(active)) {
    flushSync(() => { active.blur() })
  }
  form.requestSubmit()
  if (active instanceof HTMLElement && active.isConnected) active.focus()
}
