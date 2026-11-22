import { useEffect, type RefObject } from 'react'

/**
 * **A panel that closes when he is done with it** (UX-11 items 10 and 21, D-1070): while `open`, a press anywhere outside
 * the given elements, or an Esc that nothing nearer has taken (`defaultPrevented` — a dialog's own, a field's own), calls
 * `onDismiss` with how it was asked. The trigger belongs among `inside`, so its own press toggles rather than closing and
 * reopening. Where the focus goes after is the caller's: back to the trigger after an Esc, left where he pressed after a
 * press outside.
 *
 * Used by the day's filter panel and the tag form's emoji box — the two non-modal panels with no Radix primitive under
 * them. A modal is `Dialog`'s (a press beside it never closes it, D-574); a menu is Radix's.
 */
export type DismissedBy = 'escape' | 'outside'

export function useDismiss(open: boolean, inside: readonly RefObject<HTMLElement | null>[], onDismiss: (by: DismissedBy) => void): void {
  useEffect(() => {
    if (!open) return
    const press = (event: PointerEvent): void => {
      const target = event.target
      if (target instanceof Node && inside.some((ref) => ref.current?.contains(target) === true)) return
      onDismiss('outside')
    }
    const key = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onDismiss('escape')
    }
    // The press is caught on its way down, so a control under the pointer that stops its own events still closes it.
    document.addEventListener('pointerdown', press, true)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', press, true)
      document.removeEventListener('keydown', key)
    }
  }, [open, inside, onDismiss])
}
