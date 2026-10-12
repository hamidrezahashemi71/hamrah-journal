import { definitionFor } from '../../../../shared/instrument-definition.ts'
import { formatMinor } from '../../../../shared/money.ts'
import { formatScaled } from '../../../../shared/price.ts'
import { breakEvenBp } from '../../../../shared/break-even.ts'
import { plannedRrHundredths, riskForVolumeMinor, riskPctBpOf } from '../../../../shared/risk.ts'
import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import type { CopyField } from './clipboardValue.ts'
import { formatLots, formatPct, formatRr } from './format.ts'
import { RISK_WORDS } from './locale/index.ts'
import styles from './PositionSummary.module.css'

/**
 * A saved position, read back — the block `#plan` and `#trade` print under their hashtag.
 *
 * ## Why this is not optional
 *
 * `SPEC.md` §9 says he must be able to reopen a day a week later "with every image and number
 * intact", and a number that is stored and never rendered is not intact from the only point of
 * view that counts. UX rule 9 says the same thing from the other side: a journal is read by
 * scanning, and a card whose numbers live only inside its edit dialog cannot be scanned at all.
 *
 * ## Two lines, and the order is the point (13a)
 *
 * It was one run of six label/value pairs with risk and R:R last — the two figures he is checking when
 * he scans a day, and inside the 600px column the run wrapped wherever the values happened to fall. The
 * headline now carries the instrument and side, then **risk and R:R**; the ledger carries size, entry,
 * stop and target in fixed columns. Reading order is the visual order, so a screen reader meets risk
 * first too. Every figure that was here still is (`PositionSummary.module.css` has the layout's reasons).
 *
 * ## Everything here is derived, and derived the same way the form derives it
 *
 * The risk, the percentage and the R:R are computed from the row on every render, out of
 * `shared/risk.ts` — the same functions the form calls while he types. Storing them would be
 * D-003's defect one level down, and computing them a second way here would be worse: the card
 * would disagree with the form that wrote it.
 *
 * The percentage is measured against **`balance_at_plan_minor`**, the balance frozen when the card
 * was saved (Part 3 §14). That column exists for exactly this line: against today's balance a 1%
 * plan made at $10,000 would read 0.83% once the account reached $12,000 — a figure that was never
 * true and that nobody chose.
 *
 * ## It names no kind
 *
 * It takes a card and an instruments list, and shows what it finds. Both kinds that carry a
 * position use it; a kind that does not never renders it. That is the D-040 pattern — the shell,
 * and now this, are composed by each View rather than switched on centrally.
 */
export function PositionSummary({
  card,
  instruments,
  currency,
  rrCompanion,
  copy,
}: {
  card: Card
  instruments: readonly Instrument[]
  currency: string
  /**
   * A figure worked from the R:R, placed immediately **before** it — `PlanView` passes `BreakEvenPart` (14, D-203).
   * Before rather than after, because the R:R holds the trailing edge the ledger ends on (D-177). A render slot
   * rather than a flag: the block still names no kind, and the trade and the strip simply pass nothing.
   */
  rrCompanion?: (rrHundredths: number) => React.ReactNode
  /**
   * A control beside each ledger figure — `PlanView` and `TradeView` pass `CopyFigure` (14b D-207, 14e D-217). Outside
   * the figure's value, so the figure reads as it did; a slot for the same reason as `rrCompanion`. The strip passes none.
   */
  copy?: (field: CopyField, instrument: Instrument) => React.ReactNode
}) {
  const position = useWords(RISK_WORDS).position
  const fields = useWords(RISK_WORDS).fields
  const readout = useWords(RISK_WORDS).readout
  const instrument = definitionFor(instruments, card.symbol)
  // No symbol is a card that is only words, which is a legitimate plan and a legitimate trade.
  if (card.symbol === null || instrument === null) return null

  const { entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target } = card
  const volume = card.volume_lots_hundredths
  const scale = instrument.price_scale
  const price = (value: number | null): string | null =>
    value === null ? null : formatScaled(value, scale)

  const risk =
    entry === null || stop === null || volume === null
      ? null
      : riskForVolumeMinor({
          instrument,
          entryScaled: entry,
          stopScaled: stop,
          volumeLotsHundredths: volume,
        })

  const rr =
    entry === null || stop === null || target === null
      ? null
      : plannedRrHundredths(entry, stop, target)

  /**
   * The denominator, and the one case where falling back is wrong.
   *
   * `balance_at_plan_minor` is null only on a card written before migration 0002. For those there
   * is no honest percentage to print — substituting today's balance would invent one — so the
   * money is shown and the percentage is simply absent.
   */
  const pctBp =
    risk === null || card.balance_at_plan_minor === null || card.balance_at_plan_minor === 0
      ? null
      : riskPctBpOf(risk, card.balance_at_plan_minor)

  return (
    <div className={styles.position}>
      <p className={styles.headline}>
        <span className={styles.side}>
          {card.symbol} {card.direction === 'SHORT' ? fields.short : fields.long}
        </span>
        {(risk !== null || rr !== null) && (
          <span className={styles.lead}>
            {risk !== null && (
              <Part label={readout.risk}>
                {formatMinor(risk)} {currency}
                {pctBp !== null && ` · ${formatPct(pctBp)}`}
              </Part>
            )}
            {rr !== null && rrCompanion?.(rr)}
            {rr !== null && <Part label={readout.rr}>{formatRr(rr)}</Part>}
          </span>
        )}
      </p>
      {[volume, entry, stop, target].some((value) => value !== null) && (
        <p className={styles.ledger}>
          {volume !== null && (
            <Part label={readout.size} column={styles.size} after={copy?.('volume', instrument)}>
              {formatLots(volume)}
            </Part>
          )}
          {entry !== null && (
            <Part label={position.entry} column={styles.entry} after={copy?.('entry', instrument)}>
              {price(entry)}
            </Part>
          )}
          {stop !== null && (
            <Part label={position.stop} column={styles.stop} after={copy?.('stop', instrument)}>
              {price(stop)}
            </Part>
          )}
          {target !== null && (
            <Part label={position.target} column={styles.target} after={copy?.('target', instrument)}>
              {price(target)}
            </Part>
          )}
        </p>
      )}
    </div>
  )
}

/**
 * **What the plan's R:R needs to win** — the saved card's break-even, quieter than the two figures it sits between.
 * No caveat here: "before costs" is the form's hint, said once where the plan is written.
 */
export function BreakEvenPart({ rrHundredths }: { rrHundredths: number }) {
  const readout = useWords(RISK_WORDS).readout
  const bp = breakEvenBp(rrHundredths)
  return bp === null ? null : (
    <Part label={readout.breakEven} column={styles.companion}>
      {formatPct(bp)}
    </Part>
  )
}

/**
 * A label, then its value — two adjacent spans with nothing between them, which `warnings.spec.ts` reads as
 * `R:R1.50`. `column` pins a ledger figure to its own grid column, so an absent neighbour moves nothing. `after` sits
 * after the value, outside its left-to-right isolation so a control's messages run the page's way, and is drawn over
 * the label (`.revealing`) — there is no room beside the figure.
 */
function Part({
  label,
  column,
  after,
  children,
}: {
  label: string
  column?: string | undefined
  after?: React.ReactNode
  children: React.ReactNode
}) {
  const classes = [styles.part, column, after === undefined ? undefined : styles.revealing].filter(Boolean).join(' ')
  return (
    <span className={classes}>
      <span className={styles.label}>{label}</span>
      {/* Isolated left-to-right, like every figure on a card: `100.00 USD · 1.00%` must not reorder (D-155). */}
      <span className={styles.value} dir="ltr">
        {children}
      </span>
      {after}
    </span>
  )
}
