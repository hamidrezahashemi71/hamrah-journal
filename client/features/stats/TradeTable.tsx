import type { TradeLine } from '../../../shared/schemas/stats-layout.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Money } from '../../design/index.ts'
import { formatRr } from '../cards/risk/format.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { useBalanceVeil } from '../day-rules/dayRules.ts'
import { Veiled } from '../day-rules/Veiled.tsx'
import { STATS_WORDS } from './locale/index.ts'
import { MoneyR } from './MoneyR.tsx'
import { usePlayName } from './PlaysTable.tsx'
import { veilDayOf } from './tradeVeil.ts'
import styles from './Stats.module.css'

/** What the first column says: the date and the time on «آمار», the time alone on a day's own page. */
type TradeTableWhen = 'date-time' | 'time'

/**
 * **The trade table — one table, on «آمار» and on the day's page** (STATS-1C B4, D-987; widened by UX-10B item 7, D-1018).
 * Each row: when, symbol, side, setup, the three prices as recorded, net · R, what the broker charged, his «طبق پلن» and
 * the R:R its prices planned. A play put on after the close says so beside it, quietly (D-1188). **Veiled row by row** where
 * the balance is: the net's money, the swap and the commission are «••••» and not in the page at all; R, prices and side
 * stay, as on the card (D-667). A figure not recorded says so, never 0. Wider than its column, it scrolls inside its own
 * frame — the page never does.
 */
export function TradeTable({ rows, currency, accountId, when }: { rows: readonly TradeLine[]; currency: string; accountId: string; when: TradeTableWhen }) {
  const words = useWords(STATS_WORDS)
  const columns = words.trades.columns
  const answer = useWords(REVIEW_WORDS).answer
  const playName = usePlayName()
  const veil = useBalanceVeil(accountId)
  const none = words.equity.noneYet
  return (
    <div className={styles.tradeScroll} role="region" aria-label={words.trades.title} tabIndex={0} data-trade-scroll>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{when === 'time' ? columns.time : columns.day}</th>
            <th scope="col">{columns.symbol}</th><th scope="col">{columns.side}</th><th scope="col">{columns.setup}</th>
            <th scope="col">{columns.entry}</th><th scope="col">{columns.stop}</th><th scope="col">{columns.target}</th>
            <th scope="col">{columns.net}</th><th scope="col">{columns.swap}</th><th scope="col">{columns.commission}</th>
            <th scope="col">{columns.adherence}</th><th scope="col">{columns.rr}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const veiled = veil.veiled(veilDayOf(row))
            const time = row.occurred_at.slice(11, 16)
            return (
              <tr key={row.card_id} data-trade={row.card_id} data-trade-veiled={veiled ? '' : undefined}>
                <th scope="row"><bdi className="tabular" dir="ltr">{when === 'time' ? time : `${row.journal_day} ${time}`}</bdi></th>
                <td data-cell="symbol"><bdi dir="ltr">{row.symbol ?? none}</bdi></td>
                <td data-cell="side">{row.direction === null ? none : words.trades.side[row.direction]}</td>
                <td data-cell="setup"><bdi dir="auto">{playName(row.setup)}</bdi>{row.setup_named_after_close && <> <span className={styles.quiet} data-after-close>{words.trades.afterClose}</span></>}</td>
                <PriceCell cell="entry" price={row.entry} none={none} />
                <PriceCell cell="stop" price={row.stop} none={none} />
                <PriceCell cell="target" price={row.target} none={none} />
                <td data-cell="net"><MoneyR figure={row.figure} currency={currency} veiled={veiled} /></td>
                <CostCell cell="swap" minor={row.swap_minor} currency={currency} veiled={veiled} none={none} />
                <CostCell cell="commission" minor={row.commission_minor} currency={currency} veiled={veiled} none={none} />
                <td data-cell="adherence">{row.plan_adherence === null ? answer.blank : answer[row.plan_adherence]}</td>
                <td className="tabular" data-cell="rr">{row.rr_hundredths === null ? none : formatRr(row.rr_hundredths)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** A price exactly as the dataset spells it — Latin, left to right, never parsed or rounded (DS P1). */
function PriceCell({ cell, price, none }: { cell: string; price: string | null; none: string }) {
  return <td data-cell={cell}>{price === null ? none : <bdi className="tabular" dir="ltr">{price}</bdi>}</td>
}

/** What the broker charged, in its own sign and no tone: a cost is not a result. */
function CostCell({ cell, minor, currency, veiled, none }: { cell: string; minor: number | null; currency: string; veiled: boolean; none: string }) {
  return <td data-cell={cell}>{minor === null ? none : <Veiled veiled={veiled}><Money minor={minor} currency={currency} /></Veiled>}</td>
}
