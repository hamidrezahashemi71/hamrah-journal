import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { PreviewHalf, SendPreview } from '../../../server/executor/service.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { PLAN_EXECUTOR_WORDS } from './locale/index.ts'
import styles from './PlanExecutor.module.css'

/**
 * **The numbers above the send dialog's rows** (EXEC-1 item 4) — out of `SendButton.tsx`, which keeps the reading and the sending.
 *
 * **A two-target plan shows its halves** (PLAN-PARTS-2, D-1237): what they share as before, then a row a half — its target, lots,
 * R:R and risk — and their sum, which is the plan's own total and what the rows below judge. Its R:R has no sum.
 */
export function PreviewNumbers({ preview, currency }: { readonly preview: SendPreview; readonly currency: string }) {
  const words = useWords(PLAN_EXECUTOR_WORDS)
  const money = (minor: number): string => `${formatMinor(minor)} ${currency}`
  const rr = (hundredths: number | null): string | null => (hundredths === null ? null : formatScaled(hundredths, 100))
  const risk = preview.risk_minor === null ? null : words.riskValue(money(preview.risk_minor), rr(preview.risk_pct_bp))
  const { halves } = preview
  const rows: readonly (readonly [string, string | null])[] = [
    [words.rows.entry, preview.entry], [words.rows.sl, preview.sl],
    ...(halves !== undefined ? [] : [[words.rows.tp, preview.tp], [words.rows.lots, preview.lots], [words.rows.risk, risk], [words.rows.rr, rr(preview.rr_hundredths)]] as const),
  ]
  const cells = (half: PreviewHalf): readonly (string | null)[] => [half.tp, half.lots, rr(half.rr_hundredths), half.risk_minor === null ? null : money(half.risk_minor)]
  return (
    <>
      <dl className={styles.numbers} data-executor-preview>
        {rows.map(([label, value]) => (
          <div key={label} className={styles.number}><dt>{label}</dt><dd dir="ltr">{value ?? words.unknown}</dd></div>
        ))}
      </dl>
      {halves !== undefined && (
        <table className={styles.halves} data-executor-halves>
          <thead>
            <tr><td />{[words.rows.tp, words.rows.lots, words.rows.rr, words.rows.risk].map((label) => <th key={label} scope="col">{label}</th>)}</tr>
          </thead>
          <tbody>
            {halves.map((half, index) => (
              <tr key={index} data-executor-half={index + 1}>
                <th scope="row">{words.halves.half[index === 0 ? 1 : 2]}</th>
                {cells(half).map((value, cell) => <td key={cell}><bdi dir="ltr">{value ?? words.unknown}</bdi></td>)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-executor-halves-sum>
              <th scope="row">{words.halves.sum}</th><td />
              <td><bdi dir="ltr">{preview.lots ?? words.unknown}</bdi></td><td />
              <td><bdi dir="ltr">{risk ?? words.unknown}</bdi></td>
            </tr>
          </tfoot>
        </table>
      )}
    </>
  )
}
