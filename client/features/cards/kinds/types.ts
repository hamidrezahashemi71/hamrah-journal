import type { CardKindDefinition } from '../../../../shared/card-kinds/types.ts'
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
  onSubmit: (input: CardWriteInput) => Promise<void>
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
