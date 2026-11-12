import { createContext } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'

/**
 * **What the card dialog and an editor kind's form share** (NOTE-1A, D-966, D-967) — given by `CardFormDialog` to a kind
 * whose registry says `writing: 'editor'`, read by its form. The dialog owns Esc, ×, its size and its close; the form owns
 * the text. Mutable boxes rather than state where nothing renders from them, as `FormUntouchedContext` is.
 */
export interface EditorSession {
  /** «تمام‌صفحه»: the dialog at its `reader` size, the whole window, instead of `chat`'s. */
  readonly full: boolean
  readonly toggleFull: () => void
  /** Set by Ctrl+S just before the form submits: this save leaves the dialog open. */
  readonly stay: { current: boolean }
  /** Take in what the page holds that the editor has not read yet — the dialog runs it in `flushSync`, then asks (D-967). */
  readonly sync: { current: (() => void) | null }
  /** Whether the text holds words not yet written to the journal — read at the keypress, from the editor itself (D-967). */
  readonly dirtyNow: { current: (() => boolean) | null }
  /** What closing does first: the seal of what autosave wrote (D-966). False: it could not, and the dialog stays. */
  readonly beforeClose: { current: (() => Promise<boolean>) | null }
  /** The card a new note became at its first Ctrl+S (R4) — autosave writes to it from then on. */
  readonly saved: Card | null
}

export const EditorSessionContext = createContext<EditorSession | null>(null)
