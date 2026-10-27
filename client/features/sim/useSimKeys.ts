import { useEffect, useEffectEvent } from 'react'

import { transportKeyOf, type TransportKey } from './transportKeys.ts'

/**
 * **The transport bar's keys, listened for** (SIM-3 item 4, D-756) — the impure half of `transportKeys.ts`, as
 * `useCardKeymap` is of `keymap.ts`, and with its DOM guards: nothing while a dialog or a list is open, nothing on the
 * day tabs (their own arrows move a day).
 *
 * **In the capture phase, and stopped there.** The journal's keymap listens on the window too, where → is a day step;
 * a key the bar takes is stopped before that listener hears it, so one press is never a bar *and* a day. The bar wins
 * by the order of the phases — no branch on which page is the simulator's.
 */
export function useSimKeys(onKey: (key: TransportKey) => void): void {
  const handle = useEffectEvent((event: KeyboardEvent) => {
    if (document.querySelector('dialog[open], [role="listbox"], [role="menu"]') !== null) return
    const focused = document.activeElement
    if (focused?.closest('[role="tablist"]') != null) return
    const key = transportKeyOf(event, document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr', focused)
    if (key === null) return
    event.preventDefault()
    event.stopPropagation()
    onKey(key)
  })

  useEffect(() => {
    const listener = (event: KeyboardEvent): void => { handle(event) }
    window.addEventListener('keydown', listener, { capture: true })
    return () => { window.removeEventListener('keydown', listener, { capture: true }) }
  }, [])
}
