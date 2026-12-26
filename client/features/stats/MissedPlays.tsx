import { Fragment } from 'react'

import type { StatsReport } from '../../../shared/schemas/stats.ts'
import type { HypoVersionRow } from '../../../shared/schemas/stats-expectancy.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatPct } from '../cards/risk/format.ts'
import { signedR } from '../cards/kinds/trade/outcome/excursionText.ts'
import { CompleteLink } from '../completion/CompleteLink.tsx'
import { STATS_WORDS } from './locale/index.ts'
import { usePlayName, versionText } from './PlaysTable.tsx'
import { isSmallSample } from './unit.ts'
import styles from './Stats.module.css'
import blocks from './StatsBlocks.module.css'

/**
 * **The missed plans per play — hypothetical** (PLAY-1A 1.4, D-994): under the missed block's line, one row per play
 * the missed plans name (its versions under it, as «به تفکیک پلی» draws them), with n, the plans that reached their
 * target and their stop, the win rate over those two, and the mean of the hypothetical R — its interval, how many have
 * an R, «R نامعلوم», «نمونه کم است» under 20, as an expectancy is drawn. Decided and no mean — two-target plans alone, which no
 * mean holds (D-1248) — is «R نامعلوم», never «none has reached». **R only**: a missed plan moved no money, so no
 * money is shown and no R here stands beside one (R5's named exception). The caption says it is hypothetical and never
 * added to the real trades — it is its own table, in its own block, sharing no row with them.
 */
export function MissedPlaysTable({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS).missed.plays
  const name = usePlayName()
  if (report.missed_plays.length === 0) return null
  return (
    <table className={styles.table} data-missed-plays>
      <caption className={styles.quiet}>{words.caption}</caption>
      <thead>
        <tr>
          <th scope="col">{words.columns.play}</th><th scope="col">n</th><th scope="col">{words.columns.target}</th>
          <th scope="col">{words.columns.stop}</th><th scope="col">{words.columns.winRate}</th><th scope="col">{words.columns.meanR}</th>
        </tr>
      </thead>
      <tbody>
        {report.missed_plays.map((row) => (
          <Fragment key={row.play ?? ''}>
            <tr data-missed-play={row.play ?? ''}>
              <th scope="row">
                <bdi dir="auto">{name(row.play)}</bdi>
                {row.play === null && <CompleteLink accountId={report.account_id} from={report.from} to={report.to} />}
              </th>
              <HypoCells row={row} />
            </tr>
            {row.versions.map((version) => (
              <tr key={version.version} className={styles.version} data-missed-play-version={version.version}>
                <th scope="row"><bdi dir="ltr">{versionText(version.version)}</bdi></th>
                <HypoCells row={version} />
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  )
}

function HypoCells({ row }: { row: Omit<HypoVersionRow, 'version'> }) {
  const words = useWords(STATS_WORDS)
  const { r_mean_hundredths: mean, r_low_hundredths: low, r_high_hundredths: high } = row
  return (
    <>
      <td className="tabular" data-cell="n">{row.n}</td>
      <td className="tabular" data-cell="target">{row.target_n}</td>
      <td className="tabular" data-cell="stop">{row.stop_n}</td>
      <td className="tabular" data-cell="win-rate">{row.win_bp === null ? '—' : formatPct(row.win_bp)}</td>
      <td data-cell="mean-r">
        {mean === null ? <span className={styles.quiet}>{row.target_n + row.stop_n === 0 ? words.missed.plays.noDecided : words.missed.plays.unknownR(row.n)}</span> : (
          <span className={blocks.figures} data-hypo-r>
            <bdi className="tabular" dir="ltr">{signedR(mean)}</bdi>
            {low !== null && high !== null && <span className={styles.quiet}>{words.expectancy.interval(signedR(low), signedR(high))}</span>}
            <span className="tabular">{words.expectancy.n(row.n, row.r_n)}</span>
            {row.n > row.r_n && <span data-r-unknown>{words.missed.plays.unknownR(row.n - row.r_n)}</span>}
            {isSmallSample(row) && <span className={styles.small} data-small-sample>{words.expectancy.small}</span>}
          </span>
        )}
      </td>
    </>
  )
}
