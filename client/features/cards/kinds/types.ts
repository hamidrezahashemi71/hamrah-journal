import type { CardKindDefinition } from '../../../../shared/card-kinds/types.ts'
import type { Card } from '../../../../shared/schemas/card.ts'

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
}

/** What a kind registers on the client. `Form` joins this on day 7. */
export interface CardKindUi {
  View: (props: CardViewProps) => React.ReactNode
}
