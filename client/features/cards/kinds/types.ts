import type { CardKindDefinition } from '../../../../shared/card-kinds/types.ts'
import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import type { Card, UpdateCardInput } from '../../../../shared/schemas/card.ts'

/**
 * What every card View is handed. One shape for all four kinds, so the list can render any of
 * them without knowing which it has.
 */
export interface CardViewProps {
  card: Card
  /** The kind's own definition, from the shared registry — hashtag, label, accent. */
  definition: CardKindDefinition
  /** The account's balance after this card, for kinds that move it. Null for kinds that do not. */
  balanceAfterMinor: number | null
  currency: string
  /**
   * The row's edit/delete controls, built once by the list. Each View drops it into its own
   * `CardShell` — the same reason the shell itself is composed per kind rather than centrally
   * (D-040): where the controls go is the kind's business, what they do is not.
   */
  actions?: React.ReactNode
  /**
   * The instant's date, present only when it differs from the day this row is filed under.
   * Threaded like `actions`: computed once by the list, placed by the kind.
   */
  dateNote?: string
  /**
   * The card's screenshots, or absent when it has none — or when its kind does not carry them
   * at all. Threaded the same way, for the same reason: whether a kind has images is
   * `definition.hasImages`, and the list is the one place on this side that reads it (D-051).
   */
  media?: React.ReactNode
}

/**
 * The columns a kind's own schema declares — everything about a card except the ones every card
 * has. Derived from `UpdateCardInput`, so a column added for a fifth kind appears here with no
 * edit: the row schema stays the single source of truth (D-015).
 *
 * `kind` is absent because a card does not change kind, and `sort_index` because position is the
 * server's to assign (D-027).
 */
export type CardPayload = Omit<UpdateCardInput, 'day' | 'kind' | 'occurred_at'>

/** A kind's own columns, plus the two every card has. What a form sends. */
export type CardWriteInput = CardPayload & { day: string; occurred_at: string }

/**
 * Attach the staged screenshots to a card that now exists.
 *
 * The frame builds this and the *caller* runs it, because the two halves of a save belong to
 * different owners: only the frame knows what is in the strip, and only the caller knows when it
 * is safe to close the dialog. An upload needs a card id, and on a create there is no id until
 * the row is written — so this runs between the save and the close, and a failure leaves the
 * dialog open with everything still on screen (UX rule 4).
 *
 * It resolves immediately for a kind whose `hasImages` is false; the caller never asks.
 */
export type AttachImages = (cardId: string) => Promise<void>

/**
 * What every card Form is handed — the writing counterpart of `CardViewProps`.
 *
 * A Form owns its kind's columns completely: it seeds them from `card`, validates them against
 * `definition.schema`, and builds the payload. Nothing outside the kind's own folder assembles
 * card columns, which is how the third "which kind?" question of a create flow gets answered
 * without a `switch` (D-046).
 */
export interface CardFormProps {
  /** The card being edited, or undefined when creating. Seeds every field. */
  card: Card | undefined
  /** The journal day the form opens on: the card's own, or the selected day tab. */
  day: string
  definition: CardKindDefinition
  /**
   * The images the card already has — passed straight through to `CardFormFrame`, which is the
   * only thing that looks at them. A Form neither reads nor renders them: whether a kind has
   * images at all is `definition.hasImages`, and the frame owns that gate (D-051).
   */
  images?: readonly CardImage[]
  /**
   * Where this form's draft is stored, built by the dialog and passed straight through to
   * `CardFormFrame` — a `Form` neither reads nor writes it. Threaded like `images`, for the same
   * reason: the frame owns the machinery, the kind owns only its own fields.
   */
  draftKey: string
  onSubmit: (input: CardWriteInput, attachImages: AttachImages) => Promise<void>
  onCancel: () => void
}

/**
 * What a kind registers on the client. A missing half is a compile error, and a guard test
 * proves both are really components.
 */
export interface CardKindUi {
  View: (props: CardViewProps) => React.ReactNode
  Form: (props: CardFormProps) => React.ReactNode
}
