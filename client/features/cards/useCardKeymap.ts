import { useEffect, useEffectEvent } from 'react'

import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import { CALCULATOR_KEY, dayStepOf, isBareKey, isFastPlanKey, isTypingIn, kindForDigit, NEW_CARD_KEY, ownsKeys } from './keymap.ts'

/**
 * The impure half of the keyboard map: one `keydown` listener on the window.
 *
 * Everything about *which key means what* is pure and lives in `keymap.ts`. What is left here is
 * subscription and the three conditions under which the app must keep its hands off the keyboard —
 * which is the part that cannot be unit-tested without a browser, and so is the part kept small
 * enough to check by hand.
 *
 * **`useEffectEvent`, not a dependency array.** The handlers are defined inline by `MonthPage` and
 * so are new on every render. Listing them as effect dependencies would tear down and re-add the
 * window listener on every keystroke, every fetch, every hover — the exact waste
 * `client-event-listeners` is about. `useEffectEvent` (React 19.3) reads the latest ones without
 * making them dependencies, so the effect runs once per mount and closes over nothing stale. A ref
 * would do the same job with more moving parts; this is React's own primitive for it.
 *
 * The rule's own remedy — `useSWRSubscription` to share one listener across N instances — does not
 * apply and is not available: there is exactly one `MonthPage` mounted at a time, so N is 1, and
 * SWR is a dependency D-036 rules out.
 */
interface CardKeymapOptions {
  /**
   * Off while a dialog is open. Bare keys belong to the dialog then, and the picker underneath is
   * behind an inert backdrop — opening a second card form over the first would be nonsense.
   */
  enabled: boolean
  /**
   * A digit was pressed: start a card of that kind. **Absent when there is no day to write in** — the
   * digit then does nothing, as it did before the calculator key made the map worth having with no
   * day selected.
   */
  onPickKind?: (id: CardKindId) => void
  /** `N` was pressed: move focus to the picker, where the digits are shown. Absent with no day. */
  onFocusPicker?: () => void
  /** `C` was pressed: open the scratch calculator. Needs no day — it writes nothing. */
  onOpenCalculator: () => void
  /** `F` was pressed: «پلن سریع» (FAST-PLAN-1, D-1213). Absent with no day. */
  onFastPlan?: () => void
  /** ← or → (WRAP-1 item 7): one day back or forward, as the tabs lie on screen. Absent with no day selected. */
  onStepDay?: (step: 1 | -1) => void
}

export function useCardKeymap({ enabled, onPickKind, onFocusPicker, onOpenCalculator, onFastPlan, onStepDay }: CardKeymapOptions): void {
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    /**
     * `enabled` is tested **here**, not in the effect's dependencies.
     *
     * Subscribing and unsubscribing as dialogs open and close looked tidier and left a real gap:
     * the listener is re-added by an effect, which runs a commit *after* the dialog unmounts, so
     * for one frame after closing a dialog the keyboard map was dead. A browser check caught it —
     * `Esc` then `1` did nothing, and every unit test passed.
     *
     * One frame is beneath a human, so this was not a bug he would ever have hit. But the version
     * without the gap is also the simpler one: a single listener for the life of the page, no
     * churn on every dialog, and nothing to get the dependency array wrong about later.
     */
    if (!enabled) return

    /**
     * **And not while any dialog is open, whoever opened it** (11d). `enabled` covers the dialogs the
     * page owns; the screenshot viewer is opened by the card holding the image, and the page never
     * hears of it — so `1` pressed over a screenshot started a new card behind a modal. Asking the DOM
     * covers that dialog and every later one, without each having to be threaded up to `MonthPage`.
     */
    if (document.querySelector('dialog[open]') !== null) return

    /**
     * **Nor while a list is open** (UX-3, D-441) — the language select in the toolbar, the account switcher in the
     * sidebar. A key pressed into an open list belongs to the list: it is how a list is searched. Found by the
     * language select's own spec — `1` over the open list started a card behind it. Asked of the DOM for the dialog
     * rule's reason: a list exists only while it is open, and no list has to be threaded up to `MonthPage`.
     * A card's open «…» menu is a list of the same kind (FIELD-1D): its arrows and letters are the menu's, not a day's.
     */
    if (document.querySelector('[role="listbox"], [role="menu"]') !== null) return

    // A key held with Ctrl, Alt or Meta belongs to the browser or the OS, not to us.
    if (!isBareKey(event)) return

    /**
     * And a key going into a text field belongs to the field.
     *
     * `document.activeElement` rather than `event.target`, deliberately: they agree in every
     * ordinary case, but a keystroke arriving while focus sits on `<body>` reports the body as its
     * target, and what this needs to know is where the caret *is*.
     */
    if (isTypingIn(document.activeElement)) return

    // Nor a key going into a part that answers its own — the context questions' 1 / 2 / 3, arrows and Esc (SMB7-B).
    if (ownsKeys(document.activeElement)) return

    // ← / → move a day — except on the day tabs, whose own arrows already do (Radix), so one press is never two days.
    const step = dayStepOf(event.key, document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr')
    if (step !== null) {
      if (onStepDay === undefined || document.activeElement?.closest('[role="tablist"]') != null) return
      event.preventDefault()
      onStepDay(step)
      return
    }

    if (event.key === CALCULATOR_KEY || event.key === CALCULATOR_KEY.toUpperCase()) {
      event.preventDefault()
      onOpenCalculator()
      return
    }

    if (event.key === NEW_CARD_KEY || event.key === NEW_CARD_KEY.toUpperCase()) {
      if (onFocusPicker === undefined) return
      event.preventDefault()
      onFocusPicker()
      return
    }

    if (isFastPlanKey(event)) {
      if (onFastPlan === undefined) return
      event.preventDefault()
      onFastPlan()
      return
    }

    // `picked`, not `kind`: the word means *card kind* in this codebase and the registry lint rule
    // rightly objects to it being borrowed — even for a value that really is one.
    const picked = kindForDigit(event.key)
    if (picked === null || onPickKind === undefined) return

    event.preventDefault()
    onPickKind(picked)
  })

  // Subscribed once per mount and never re-subscribed: `handleKey` reads the latest `enabled` and
  // handlers through `useEffectEvent`, so there is nothing here for a dependency to track.
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => { handleKey(event) }
    window.addEventListener('keydown', listener)
    return () => { window.removeEventListener('keydown', listener) }
  }, [])
}
