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
  /**
   * `line` (DAY-PIN-1) — the same answer where no card is drawn: the words alone, inline, with nothing in them to press, for the
   * row at the day's top that points at the card. A card whose folded row says nothing gives its first line. Absent: the row.
   */
  layout?: 'row' | 'line' | undefined
}

/**
 * The position's identity: `XAUUSD Long · 0.04`. The risk, the R:R and the four prices fold away with the rest.
 *
 * A card with no symbol is only words — a legitimate plan, as `PositionSummary` says — and has no identity line to
 * show, so this shows nothing. An unset Direction is left out rather than read as Long (D-125).
 */
export function PositionLine({ card, layout }: CardSummaryProps) {
  const fields = useWords(RISK_WORDS).fields
  if (card.symbol === null) return layout === 'line' ? <FirstLine card={card} layout={layout} /> : null
  const side = card.direction === null ? null : card.direction === 'SHORT' ? fields.short : fields.long
  const words = (
    <>
      <bdi dir="ltr">{card.symbol}</bdi>
      {side !== null && ` ${side}`}
      {card.volume_lots_hundredths !== null && (
        <>
          {' · '}
          <bdi dir="ltr">{formatLots(card.volume_lots_hundredths)}</bdi>
        </>
      )}
    </>
  )
  return layout === 'line' ? words : <p className={styles.summary}>{words}</p>
}

/**
 * The first line he wrote, on one line, clipped with an ellipsis and never re-wrapped. `dir="auto"`, because the
 * line is his and may be Farsi or English (UX rule 5).
 */
export function FirstLine({ card, layout }: CardSummaryProps) {
  const line = firstLineOf(card.body)
  if (line === null) return null
  if (layout === 'line') return <bdi dir="auto">{line}</bdi>
  return (
    <p className={styles.summary} dir="auto">
      {line}
    </p>
  )
}

/** Nothing: the header already carries what identifies this card — a Result's money is its amount. */
export function NoLine({ card, layout }: CardSummaryProps) {
  return layout === 'line' ? <FirstLine card={card} layout={layout} /> : null
}

/** The first line with anything on it, or `null` for a body that is empty or only blank lines. */
export function firstLineOf(body: string): string | null {
  return body.split('\n').map((line) => line.trim()).find((line) => line !== '') ?? null
}
