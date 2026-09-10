import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { CardActions } from './CardActions.tsx'
import { getCardKindUi } from './kinds/index.ts'
import styles from './CardList.module.css'

/**
 * A day's cards, in order.
 *
 * **There is not one card-kind name in this file, and there must never be.** It looks a
 * definition up in the shared registry and a View up in the client registry, and renders
 * whatever comes back. That is the whole acceptance criterion of ARCHITECTURE.md §3 on the
 * client side: adding a fifth kind changes nothing here.
 *
 * The balance passed to each View comes from the `balances` map the API returns, which is keyed
 * by the id of cards that moved the balance. A card that did not move it gets null and leaves the
 * rail empty — so the rail reprints the number exactly where it changed.
 */
interface CardListProps {
  cards: Card[]
  balances: Record<string, number>
  currency: string
  onEdit: (card: Card) => void
  onDelete: (card: Card) => void
}

export function CardList({ cards, balances, currency, onEdit, onDelete }: CardListProps) {
  return (
    // An ordered list, because that is what a day of a journal is: the order carries meaning and
    // the count is worth announcing. Each View renders an <article> inside its <li>.
    <ol className={styles.list}>
      {cards.map((card) => {
        const definition = getCardKind(card.kind)
        const { View } = getCardKindUi(card.kind)

        return (
          <li key={card.id}>
            <View
              card={card}
              definition={definition}
              balanceAfterMinor={balances[card.id] ?? null}
              currency={currency}
              // Built here, placed by the kind. The list still names no kind; the View still
              // decides where its controls sit (D-040).
              actions={
                <CardActions
                  onEdit={() => { onEdit(card) }}
                  onDelete={() => { onDelete(card) }}
                />
              }
            />
          </li>
        )
      })}
    </ol>
  )
}
