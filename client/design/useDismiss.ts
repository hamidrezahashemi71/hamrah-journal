import { useEffect, type RefObject } from 'react'

/**
 * **A panel that closes when he is done with it** (UX-11 items 10 and 21, D-1070): while `open`, a press anywhere outside
 * the given elements, or an Esc, calls `onDismiss` with how it was asked. The trigger belongs among `inside`, so its own
 * press toggles rather than closing and reopening.
 *
 * **Which Esc is its**: every Esc but one meant for a layer above the page — a modal `<dialog>` (its own, D-574), a Radix
 * menu or list box (their own) — whatever the focus. It is heard on the way down, before a tooltip's own Esc handler takes
 * the key (Radix's, in the capture phase too, marks it `defaultPrevented`): pointing at an icon must not cost a second Esc
 * (the review's finding). Another panel of the page closed by the same key closes this one too.
 *
 * **Where the focus goes is the caller's** — back to its trigger after an Esc only when the focus was its own (inside or
 * on the trigger, or nowhere), never pulled out of another control; left where he pressed after a press outside.
 *
 * Used by the day's filter panel and the tag form's emoji box — the two non-modal panels with no Radix primitive under
 * them. A modal is `Dialog`'s (a press beside it never closes it, D-574); a menu is Radix's.
 */
export type DismissedBy = 'escape' | 'outside'

const LAYER_ABOVE = 'dialog, [role="menu"], [role="listbox"]'

export function useDismiss(open: boolean, inside: readonly RefObject<HTMLElement | null>[], onDismiss: (by: DismissedBy) => void): void {
  useEffect(() => {
    if (!open) return
    const press = (event: PointerEvent): void => {
      const target = event.target
      if (target instanceof Node && inside.some((ref) => ref.current?.contains(target) === true)) return
      onDismiss('outside')
    }
    const key = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (event.target instanceof Element && event.target.closest(LAYER_ABOVE) !== null) return
      onDismiss('escape')
    }
    // Both on their way down: a control under the pointer that stops its own events still closes it, and a tooltip's
    // Esc does not swallow the panel's.
    document.addEventListener('pointerdown', press, true)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', press, true)
      document.removeEventListener('keydown', key, true)
    }
  }, [open, inside, onDismiss])
}

/** True when the focus is the caller's to hand back: inside one of `own`, or nowhere (the page itself). */
export function focusIsWithin(own: readonly RefObject<HTMLElement | null>[]): boolean {
  const active = document.activeElement
  return active === null || active === document.body || own.some((ref) => ref.current?.contains(active) === true)
}
