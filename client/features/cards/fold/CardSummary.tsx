import type { Card } from '../../../../shared/schemas/card.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { formatLots } from '../risk/format.ts'
import { RISK_WORDS } from '../risk/locale/index.ts'
import styles from './CardSummary.module.css'

/**
 * **What a folded card still says** (14c §3) — the line under the header that answers *"what is this card?"*.
 *
 * Three shapes, and none of them names a kind: `kinds/index.ts` is the one place that says which kind reads which
 * (`CardKindUi.Summary`), so a fifth kind picks one — or brings its own — inside the registry's folder.
 */
export interface CardSummaryProps {
  card: Card
}

/**
 * The position's identity: `XAUUSD Long · 0.04`. The risk, the R:R and the four prices fold away with the rest.
 *
 * A card with no symbol is only words — a legitimate plan, as `PositionSummary` says — and has no identity line to
 * show, so this shows nothing. An unset Direction is left out rather than read as Long (D-125).
 */
export function PositionLine({ card }: CardSummaryProps) {
  const fields = useWords(RISK_WORDS).fields
  if (card.symbol === null) return null
  const side = card.direction === null ? null : card.direction === 'SHORT' ? fields.short : fields.long

  return (
    <p className={styles.summary}>
      <bdi dir="ltr">{card.symbol}</bdi>
      {side !== null && ` ${side}`}
      {card.volume_lots_hundredths !== null && (
        <>
          {' · '}
          <bdi dir="ltr">{formatLots(card.volume_lots_hundredths)}</bdi>
        </>
      )}
    </p>
  )
}

/**
 * The first line he wrote, on one line, clipped with an ellipsis and never re-wrapped. `dir="auto"`, because the
 * line is his and may be Farsi or English (UX rule 5).
 */
export function FirstLine({ card }: CardSummaryProps) {
  const line = firstLineOf(card.body)
  if (line === null) return null
  return (
    <p className={styles.summary} dir="auto">
      {line}
    </p>
  )
}

/** Nothing: the header already carries what identifies this card — a Result's money is its amount. */
export function NoLine(): null {
  return null
}

/** The first line with anything on it, or `null` for a body that is empty or only blank lines. */
export function firstLineOf(body: string): string | null {
  return body.split('\n').map((line) => line.trim()).find((line) => line !== '') ?? null
}
