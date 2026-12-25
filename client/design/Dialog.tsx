import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { useWords } from '../app/locale/useWords.ts'
import { ActionRow } from './ActionRow.tsx'
import { Button } from './Button.tsx'
import styles from './Dialog.module.css'
import { COMMON_WORDS } from './locale/index.ts'
import { useToastHost } from './Toast.tsx'

/**
 * A modal, on the native `<dialog>` element.
 *
 * `showModal()` brings focus trapping, `Esc` to close, an inert background and the top layer
 * for free — every one of which a hand-rolled modal gets wrong on the first attempt, and three
 * of which are invisible until someone tries to use the app by keyboard. Zero dependencies.
 *
 * The only wiring needed is to keep React's `open` prop and the element's own state in step, and to
 * own the two ways out — `Esc` and the × at the top — so that a modal holding unsaved work asks first.
 *
 * **Every modal closes on `Esc` and on ×; one with unsaved edits asks «بستن؟» first** (owner's ruling,
 * 2026-10-18, FIELD-1A item 2, D-574 — superseding D-538's "`Esc` does nothing"). A click beside a modal
 * still never closes it. «بستن» on the prompt is the caller's `onClose`, exactly as its Cancel is — a card
 * form keeps its draft either way; «ادامهٔ ویرایش» puts him back where he was.
 */
interface DialogProps {
  open: boolean
  /**
   * The heading, as nodes — so a title containing the user's own text can wrap that text in its
   * own `dir="auto"` and nothing else.
   *
   * It was a `string`, which made `Delete ${accountName}?` unfixable: a template string has no
   * element boundary to hang `dir` on, and putting the attribute on the whole heading would have
   * resolved it against the `D` of "Delete" and never reached the name. `Toolbar` already takes a
   * `ReactNode` title for the same reason.
   */
  title: ReactNode
  /**
   * The same title as plain text, for the accessible name.
   *
   * A separate prop rather than one value doing both jobs: an attribute cannot hold elements, and
   * a screen reader needs a string. Callers whose title is already plain text pass nothing.
   */
  label?: string
  onClose: () => void
  /**
   * **Whether it holds unsaved edits right now** (D-574) — asked at the keypress or the click, so it reads the boxes
   * as they are. While it answers yes, `Esc` and × ask «تغییرات ذخیره نشده — بسته شود؟» before closing. Absent: never
   * dirty — a confirmation, the screenshot viewer — so `Esc` and × close at once.
   */
  dirty?: () => boolean
  /**
   * Whether the × is drawn — an explicit variant, not a boolean (rule 12). `shown` on every modal; `none` only on the
   * «بسته شود؟» question itself, where a × beside «بستن» would read as "yes, close" when it means "keep editing" (D-574).
   */
  closeButton?: 'shown' | 'none'
  /**
   * How wide, as an explicit variant (11d).
   *
   * - `standard` — a form or a question, capped at 32rem.
   * - `viewer` — as wide as what it shows, up to the window. A screenshot held to a form's width is a
   *   thumbnail again, which is the one thing the screenshot viewer exists not to be.
   * - `fitted` — as wide as its content asks, up to the window (HEATMAP-1): a grid of fixed cells, neither cut to a form's
   *   width nor left in an empty window.
   * - `chat` — sized like a desktop chat (UX-7 item 5): the body fills it and scrolls inside, the head and foot stay.
   * - `reader` — the read screen (READ-1): the whole window less a margin; the body scrolls, the foot is docked.
   */
  size?: 'standard' | 'viewer' | 'fitted' | 'chat' | 'reader'
  /** Keys for the dialog's own content — the viewer's ← and →. `Esc` stays the element's own. */
  onKeyDown?: (event: KeyboardEvent<HTMLDialogElement>) => void
  children: ReactNode
  footer?: ReactNode
}

export function Dialog({
  open,
  title,
  label,
  onClose,
  dirty,
  closeButton = 'shown',
  size = 'standard',
  onKeyDown,
  children,
  footer,
}: DialogProps) {
  const common = useWords(COMMON_WORDS)
  const [asking, setAsking] = useState(false)
  const requestClose = (): void => {
    if (dirty?.() === true) setAsking(true)
    else onClose()
  }
  const ref = useRef<HTMLDialogElement>(null)
  const headingId = useId()

  /**
   * **Give focus back to whatever opened this.**
   *
   * `showModal()` moves focus in and the native element restores it on `close()` — but every
   * caller here *unmounts* the dialog instead of closing it, and an open `<dialog>` removed from
   * the DOM restores nothing: focus drops to `<body>`. So saving a card, cancelling one, or
   * deleting anything left the keyboard user at the top of the document, with the toolbar, the
   * month navigation and up to 31 day tabs to tab back through.
   *
   * Runs once per mount, and captures before `showModal()` or an `autoFocus` has moved anything. The
   * `document.contains` guard is load-bearing: after a save the day list re-renders, so the row's
   * Edit button that opened this may no longer exist — focusing a detached node silently does
   * nothing and leaves focus on `<body>` anyway, which is no worse than before but worth not
   * pretending about.
   */
  // Captured in the first render, before anything of this dialog's commit can move focus: a form's `autoFocus` focuses
  // its first box during the commit, and `showModal()` in the effect below — so a capture in an effect had the opener
  // from inside the dialog. Invisible while `Esc` was the element's own close, which restores focus natively; since
  // D-574 every close is an unmount, and this is the only restore there is.
  const [opener] = useState(() => document.activeElement)
  useEffect(() => () => {
    if (opener instanceof HTMLElement && document.contains(opener)) opener.focus()
  }, [opener])

  useEffect(() => {
    const element = ref.current
    if (element === null) return

    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])

  // While open, toasts are drawn inside this modal: the page under it is inert, and a toast there would be covered (D-818).
  const registerToastHost = useToastHost()
  const toastHost = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = toastHost.current
    if (!open || element === null || registerToastHost === null) return
    return registerToastHost(element)
  }, [open, registerToastHost])

  return (
    <dialog
      ref={ref}
      className={`${styles.dialog} ${size === 'standard' ? '' : styles[size]}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          // A key a box inside already took (its own `Esc`) is not a close. Radix's menus stop theirs before it
          // gets here (D-149).
          const taken = event.defaultPrevented
          // The element never closes itself: held at the key, so no `cancel` follows — Chromium lets a second `Esc`
          // in a row through a refused `cancel` (D-538's finding). Stopped, so a prompt stacked inside this one
          // answers its own `Esc` and the modal under it never hears it.
          event.preventDefault()
          event.stopPropagation()
          if (!taken) requestClose()
          return
        }
        onKeyDown?.(event)
      }}
      onCancel={(event) => {
        // A close request that did not come through the key above (a platform's own back gesture): the same question.
        event.preventDefault()
        requestClose()
      }}
      // Pointing at the heading rather than repeating it: `aria-label` duplicating a visible `<h2>`
      // is announced twice. `label` is the fallback for a title whose nodes have no readable text
      // of their own — no caller needs it today, and having it keeps the escape hatch honest.
      {...(label === undefined
        ? { 'aria-labelledby': headingId }
        : { 'aria-label': label })}
      // Fires for Esc as well as for close(), so the parent's state cannot drift out of step
      // with the element's.
      onClose={onClose}
      // No click handler: a click beside a modal never closes it, a confirmation's included (D-574, D-538).
    >
      <div className={styles.panel}>
        <h2 className={styles.title} id={headingId}>
          {title}
        </h2>
        {children !== null && <div className={styles.body}>{children}</div>}
        {/*
          A standard modal is its own scroller, so its footer is the action row, stuck to its foot (UX-11 item 23, D-1066);
          the other sizes dock theirs by their grid.
        */}
        {footer !== undefined && (size === 'standard' ? <ActionRow ground="dialog">{footer}</ActionRow> : <div className={styles.footer}>{footer}</div>)}
        {/*
          Last in the tree, first on the screen: the grid puts it at the top, on the start side, and `sticky` keeps it
          there while the body scrolls. Last so the native focus step still lands on the form's first box, or on a
          confirmation's first button, as it always has — and the Tab order reaches it after Save.
        */}
        {closeButton === 'shown' && (
          <button type="button" className={styles.close} aria-label={common.close} title={common.close} data-dialog-close onClick={requestClose}>
            ×
          </button>
        )}
      </div>
      <div ref={toastHost} data-toast-host />
      {asking && (
        <DiscardPrompt
          onKeep={() => { setAsking(false) }}
          onDiscard={() => {
            setAsking(false)
            onClose()
          }}
        />
      )}
    </dialog>
  )
}

/**
 * **«تغییرات ذخیره نشده — بسته شود؟»** (D-574): the question a dirty modal asks before `Esc` or × closes it. A modal of
 * its own, stacked on the one asking — never dirty, and with no × of its own, so its `Esc` means «ادامهٔ ویرایش». Focus returns to the
 * box he was in when it closes (the `Dialog` above restores its opener).
 */
function DiscardPrompt({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const words = useWords(COMMON_WORDS).discard
  return (
    <Dialog
      open
      title={words.title}
      closeButton="none"
      onClose={onKeep}
      footer={
        <>
          <Button variant="secondary" onClick={onKeep} data-discard="keep">
            {words.keepEditing}
          </Button>
          <Button variant="danger" onClick={onDiscard} data-discard="close">
            {words.close}
          </Button>
        </>
      }
    >
      {null}
    </Dialog>
  )
}
