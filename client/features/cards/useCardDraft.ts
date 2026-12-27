import { useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'

import { nowIsoWithOffset } from '../../../shared/time.ts'
import { FormUntouchedContext } from './formUntouched.ts'
import {
  decideDraft,
  draftFingerprint,
  parseDraft,
  serialiseDraft,
  type CardDraft,
  type DraftContent,
} from './draft.ts'

/**
 * The impure half of drafts: `localStorage`, a debounce, and the decision made once at mount.
 *
 * Everything about *what a draft is* and *whether it may be used* is pure and lives in `draft.ts`.
 * What is here is lifecycle — the same split as `staged.ts` / `useStagedImages.ts`.
 *
 * **Read once, at mount, and never again.** A draft is a starting state, not a subscription: if
 * this re-read storage while the form was open it would fight whatever is being typed, and a
 * second tab could yank the field contents mid-sentence. One read is also what keeps this a
 * convenience rather than the second source of truth SPEC.md §2 rules out.
 */

/** Long enough that ordinary typing writes once per pause, short enough to survive a fast reload. */
const WRITE_DELAY_MS = 400

/**
 * Every access is wrapped. `localStorage` throws outright in a private window, when the quota is
 * full, and when site data is blocked — and a form that cannot be typed into because its draft
 * could not be saved would be a far worse bug than the one drafts exist to fix.
 */
function readItem(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Nothing to do and nothing to say: the draft is a convenience, and the form is unaffected.
  }
}

function removeItem(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // As above.
  }
}

/**
 * Throw away whatever a slot holds, **before** its form opens — for a form whose opening values are not the slot's to
 * override: a plan made from the calculator opens with that calculation, never with the draft the one before left
 * (`usePlanFromCalculator`, and `draft.ts` on why a seeded form needs this).
 */
export function forgetDraft(key: string): void {
  removeItem(key)
}

/** What a slot holds now, as typed; nothing when it is empty or unreadable — asked before a pasted plan's form opens (SCAN-2, D-1267). */
export const draftValuesAt = (key: string): Readonly<Record<string, string>> => parseDraft(readItem(key))?.values ?? {}

/**
 * What the form should tell the user about the draft it found.
 *
 * The discriminant is `state`, not `kind` — in this codebase `kind` means *card kind*, and the
 * lint rule guarding the registry rightly objects to the word being borrowed for anything else.
 * The same note `CardFormDialog` and `AccountsPage` carry; `StagedImage` settled on `state` too.
 */
export type DraftPrompt =
  | { readonly state: 'none' }
  /** Applied on open. The notice exists to admit what could not come back with it — screenshots. */
  | { readonly state: 'restored'; readonly draft: CardDraft }
  /** Not applied: the card changed since. He chooses (see `decideDraft`). */
  | { readonly state: 'offered'; readonly draft: CardDraft }

interface CardDraftOptions {
  /** Account + opening day + card id or kind. Stable for the life of the form. */
  key: string
  /** The card's `updated_at`, or null when creating. How a conflict is detected. */
  cardUpdatedAt: string | null
  /** What is in the form right now, rebuilt each render. */
  content: DraftContent
  /**
   * What the form would hold with no draft and nothing typed.
   *
   * Used to decide there is anything worth storing: if the two fingerprints match, the draft is
   * *deleted* rather than written. That is what stops an opened-and-abandoned dialog leaving a
   * draft that greets him with a notice about nothing — and makes typing a word then deleting it
   * leave no trace, which is the behaviour a person expects without being able to name it.
   */
  baseline: DraftContent
  /** Put a draft's values back into the form. The frame owns the fields; it knows how. */
  onApply: (draft: CardDraft) => void
}

export interface CardDraftState {
  prompt: DraftPrompt
  /** Use a draft that was offered rather than restored. */
  accept: () => void
  /** Hide the notice. The draft stays, because it was already applied. */
  dismissNotice: () => void
  /** Throw the draft away for good. */
  discard: () => void
  /** The card saved: there is nothing left unsaved to keep. */
  clear: () => void
}

export function useCardDraft({
  key,
  cardUpdatedAt,
  content,
  baseline,
  onApply,
}: CardDraftOptions): CardDraftState {
  // Lazy, so storage is read exactly once — on the first render, before anything is typed.
  const [initial] = useState(() => decideDraft(parseDraft(readItem(key)), cardUpdatedAt))

  const [prompt, setPrompt] = useState<DraftPrompt>(() => {
    if (initial.status === 'none') return { state: 'none' }
    return initial.status === 'offer'
      ? { state: 'offered', draft: initial.draft }
      : { state: 'restored', draft: initial.draft }
  })

  /**
   * Once the card is saved, stop writing.
   *
   * `clear()` removes the key, but the debounce effect would still be holding content that differs
   * from the baseline and would write it straight back — resurrecting a draft for a card that is
   * now on the server. A ref rather than state because nothing renders from it and it must take
   * effect immediately, not on the next render.
   */
  const saved = useRef(false)

  const apply = useEffectEvent((draft: CardDraft) => { onApply(draft) })

  /**
   * Apply a restorable draft once, after mount.
   *
   * In an effect rather than in the field initialisers because the frame does not own every field:
   * the kind's own `Form` is this component's *parent* and holds its own state, so putting the
   * values back is a call outward, not a starting value. One extra render, once, inside a dialog
   * that is in the middle of opening.
   */
  useEffect(() => {
    if (initial.status === 'restore') apply(initial.draft)
  }, [])

  /**
   * Write on change, debounced.
   *
   * The dependency is the fingerprint, not the content object — that object is rebuilt on every
   * render, so depending on it would restart the timer on every keystroke *and* every unrelated
   * re-render, and `js-cache-storage` is about not touching storage that often.
   */
  const fingerprint = draftFingerprint(content)
  const baselineFingerprint = draftFingerprint(baseline)

  // The same comparison answers the dialog's question — do `Esc` and × ask first? (`formUntouched.ts`, D-574). Written in
  // the commit itself, not after it: the press commits a queued edit first (`Dialog`'s `flushSync`), and this must have
  // been written by the time it reads — a passive effect could still be waiting (UX-7 item 10, D-848).
  const untouched = useContext(FormUntouchedContext)
  useLayoutEffect(() => {
    if (untouched !== null) untouched.current = fingerprint === baselineFingerprint
  }, [untouched, fingerprint, baselineFingerprint])

  const persist = useEffectEvent(() => {
    if (saved.current) return

    if (fingerprint === baselineFingerprint) {
      removeItem(key)
      return
    }
    writeItem(key, serialiseDraft(content, nowIsoWithOffset(), cardUpdatedAt))
  })

  useEffect(() => {
    const timer = setTimeout(() => { persist() }, WRITE_DELAY_MS)
    return () => { clearTimeout(timer) }
  }, [fingerprint, baselineFingerprint, key])

  /**
   * **Written once more as the form goes** (FIELD-1A, `data-integrity-reviewer`): `Esc` → «بستن» or Cancel pressed
   * inside the debounce would otherwise unmount the form with its last keystrokes unwritten — the timer above is
   * cleared, not run. A saved card skips it (`clear` set `saved`), so a stale draft never outlives its save.
   */
  useEffect(() => () => { persist() }, [])

  return {
    prompt,
    accept: () => {
      if (prompt.state !== 'offered') return
      apply(prompt.draft)
      setPrompt({ state: 'restored', draft: prompt.draft })
    },
    dismissNotice: () => { setPrompt({ state: 'none' }) },
    /**
     * Deliberately does NOT set `saved` — discarding an offer means "not that old one", not "stop
     * drafting". He carries on editing, and that work deserves a draft like any other.
     *
     * Nothing has to re-delete the key either: the form is now sitting at server state, so the
     * next debounce finds the fingerprint equal to the baseline and removes it anyway.
     */
    discard: () => {
      removeItem(key)
      setPrompt({ state: 'none' })
    },
    clear: () => {
      saved.current = true
      removeItem(key)
    },
  }
}
