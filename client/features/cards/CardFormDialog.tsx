import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Dialog } from '../../design/index.ts'
import { EditorSessionContext, type EditorSession } from '../note-editor/session.ts'
import { CardFormBody } from './CardFormBody.tsx'
import { useCardFormSupply } from './CardFormSupply.ts'
import { getCardKindUi } from './kinds/index.ts'
import type { CardSeed } from './kinds/types.ts'
import { CARDS_WORDS } from './locale/index.ts'
import type { RecordTarget } from './record.ts'
import { useCardWrite } from './useCardWrite.ts'

/**
 * Writing a card, in a modal — `CardFormBody` inside a `Dialog` (PLAN-2, D-767: the body is shared with the send
 * dialog's «اصلاح»). What the form is handed besides its card comes from `CardFormSupply`, provided by the page.
 *
 * The dialog owns the *request*; the Form owns the *columns*. That split is why the create and
 * edit paths can share one component without either of them knowing what a Result card is.
 *
 * `Dialog` wraps the native `<dialog>` (D-033), so `Esc`, focus trapping and an inert background
 * are already correct here and cost nothing.
 *
 * **A kind the editor writes** (`writing: 'editor'` — the #note, NOTE-1A) gets the editor's dialog: `chat`'s size, or the
 * whole window with «تمام‌صفحه»; Ctrl+S saves and stays; Esc asks only while words are unwritten, read at the keypress
 * from the editor itself (D-967); and closing seals what autosave wrote into one history row first (D-966).
 */
export type CardFormTarget =
  | { mode: 'create'; kind: CardKindId }
  | { mode: 'edit'; card: Card }
  /** A new card recorded from another — "Record the trade" (`record.ts`). */
  | RecordTarget
  /**
   * A new card that opens with values handed to it — a plan made from the calculator (PLAN-1). `slot` is where its
   * draft lives: never the bare new-card slot, whose stale draft would overwrite the seed (`draft.ts`).
   */
  | { mode: 'seeded'; kind: CardKindId; seed: CardSeed; slot: string }
  /** A new card made under another, from that card (UX-12 item 7): the kind's ordinary form, saved already drawn there. */
  | { mode: 'under'; kind: CardKindId; parent: Card }
  /** A new card asked one slide at a time (FAST-PLAN-1, D-1213) — the registry's `Slides`, in a draft slot of its own. */
  | { mode: 'fast'; kind: CardKindId; seed: CardSeed }

interface CardFormDialogProps {
  target: CardFormTarget
  /** The day tab being written in — where a new card is filed unless the form says otherwise. */
  day: string
  /** With the id of the card written — the page may want to know which (a plan made from the calculator). */
  onSaved: (cardId: string) => void
  onCancel: () => void
}

/** The same page's other way to a new card: one row of values handed to it, no dialog (SCAN-2, D-1271). */
export { CardFormRow } from './CardFormRow.tsx'

export function CardFormDialog({ target, day, onSaved, onCancel }: CardFormDialogProps) {
  const { accountId } = useCardFormSupply()
  const card = target.mode === 'edit' ? target.card : undefined
  const kindId = target.mode === 'edit' ? target.card.kind : target.kind
  const source = target.mode === 'record' ? target.from : undefined
  const kindLabel = useWords(getCardKindUi(kindId).words).label
  const words = useWords(CARDS_WORDS).kinds
  const title =
    card !== undefined
      ? words.editTitle(kindLabel)
      : source !== undefined
        ? words.recordTitle(kindLabel)
        : target.mode === 'fast'
          ? words.fast(kindLabel)
          : words.newTitle(kindLabel)
  const editor = getCardKind(kindId).writing === 'editor'
  const [full, setFull] = useState(false)
  const [saved, setSaved] = useState<Card | null>(null)
  const boxes = useRef({ stay: { current: false }, sync: { current: null }, dirtyNow: { current: null }, beforeClose: { current: null } } as Pick<EditorSession, 'stay' | 'sync' | 'dirtyNow' | 'beforeClose'>)
  const { handleSubmit, handleClose } = useCardWrite({
    accountId, card, kindId, source, under: target.mode === 'under' ? target.parent : undefined, onCancel,
    onSaved: (cardId, written) => {
      // The editor's Ctrl+S: the dialog stays, and a new note is now a card autosave can write to (R4).
      if (boxes.current.stay.current) {
        boxes.current.stay.current = false
        if (written !== undefined) setSaved(written)
        return
      }
      onSaved(cardId)
    },
  })

  /** Whether the form still holds only what it opened with — reported by its draft (`formUntouched.ts`). */
  const untouched = useRef(true)
  /**
   * **`Esc` and × ask first once he has changed anything** (owner's ruling, 2026-10-18, D-574 — superseding D-538's
   * "does nothing"). Changed means against what the form opened with — a card being edited, a trade recorded from a
   * plan, a plan from the calculator all open with values that are not his edits. The time a new card opens with is
   * the clock's and does not count. «بستن» is Cancel: the draft is kept (UX rule 4). The editor's words are read at the
   * keypress from the editor itself, against what was last written (D-967).
   */
  const dirty = (): boolean => {
    // The editor takes in what the page holds first, and the form commits it, so both answers are of this instant.
    const sync = boxes.current.sync.current
    if (sync !== null) flushSync(sync)
    return (boxes.current.dirtyNow.current?.() ?? false) || !untouched.current
  }
  /** The editor's close seals first; a seal that failed keeps the dialog open, with the save's own message. */
  const close = (): void => {
    const seal = boxes.current.beforeClose.current
    if (seal === null) {
      handleClose()
      return
    }
    void seal().then((sealed) => { if (sealed) handleClose() })
  }
  const session: EditorSession = { ...boxes.current, full, toggleFull: () => { setFull((was) => !was) }, saved }
  const body = <CardFormBody target={target} day={day} untouched={untouched} onSubmit={handleSubmit} onClose={editor ? close : handleClose} />

  return (
    <Dialog
      open
      title={title}
      // This dialog holds work: a click beside it never closes it (D-574), and the draft cannot rescue the
      // screenshots pasted into it, only the words.
      dirty={dirty}
      onClose={editor ? close : handleClose}
      {...(editor ? { size: full ? 'reader' as const : 'chat' as const } : {})}
    >
      {editor ? <EditorSessionContext value={session}>{body}</EditorSessionContext> : body}
    </Dialog>
  )
}
