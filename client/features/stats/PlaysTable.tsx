import { Fragment } from 'react'

import type { StatsReport } from '../../../shared/schemas/stats.ts'
import type { PlayVersionRow } from '../../../shared/schemas/stats-expectancy.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatPct } from '../cards/risk/format.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { CompleteLink } from '../completion/CompleteLink.tsx'
import { BulkPlayPress } from '../play-bulk/index.ts'
import { ExpectancyFigure } from './ExpectancyTiles.tsx'
import { STATS_WORDS } from './locale/index.ts'
import { MoneyR } from './MoneyR.tsx'
import styles from './Stats.module.css'

/**
 * **A setup's name as «آمار» says it** (STATS-1C): the dataset's spelling — `Main` the built-in play's own (HOUG-1,
 * D-1026) — and «انتخاب نشده» for never tagged, the review form's own word (§48), as the card says it.
 */
export function usePlayName(): (value: string | null) => string {
  const setup = useWords(REVIEW_WORDS).setup
  return (value) => (value === null ? setup.blank : value)
}

/** A version as a setup's title spells it — `v1.0`, Latin, the same in both languages (`setupTitle`). */
export const versionText = (version: string): string => `v${version}`

/**
 * **By play** (STATS-1C A4, D-986; by NAME since PLAY-1A, D-991). A play is a setup's name, its versions on the rows
 * under it — indented, quieter, adding up to it; his «بدون ستاپ» and the never-tagged are rows of their own (the review
 * form's own words for them), never dropped. Each row: n, win rate, expectancy with its interval, net — money first
 * (R5), the server's order (net, the most first). **Only trades whose play was named at trade time** (D-1188): the ones
 * named after their close are the table under it, drawn when there is one.
 */
export function PlaysTable({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const name = usePlayName()
  return (
    <section className={styles.block} aria-labelledby="stats-plays" data-stats-section="plays">
      <div className={styles.headingRow}>
        <h2 id="stats-plays" className={styles.heading}>{words.plays.title}</h2>
        <BulkPlayPress accountId={report.account_id} />{/* «تغییر گروهی پلی…» (SETUP-BULK-1, D-1190), through its door */}
      </div>
      {report.plays.length === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <table className={styles.table}>
          <PlayHead />
          <tbody>
            {report.plays.map((row) => (
              <Fragment key={row.play ?? ''}>
                <tr data-play={row.play ?? ''}>
                  <th scope="row">
                    <bdi dir="auto">{name(row.play)}</bdi>
                    {row.play === null && <CompleteLink accountId={report.account_id} from={report.from} to={report.to} />}
                  </th>
                  <PlayCells row={row} currency={report.currency} />
                </tr>
                {row.versions.map((version) => (
                  <tr key={version.version} className={styles.version} data-play-version={version.version}>
                    <th scope="row"><bdi dir="ltr">{versionText(version.version)}</bdi></th>
                    <PlayCells row={version} currency={report.currency} />
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
      <PlaysAfterClose report={report} />
    </section>
  )
}

/**
 * **«پلی پس از بستن»** (SETUP-BULK-1, D-1188; his ruling of 2026-12-02 11:16) — the closed trades whose play was put on them
 * after they had closed, by play name: the same columns, its own heading and one line saying why they are apart. Never
 * added to the table above it, and not drawn at all when there is none.
 */
function PlaysAfterClose({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS).plays.afterClose
  if (report.plays_after_close.length === 0) return null
  return (
    <div className={styles.block} data-plays-after-close>
      <h3 id="stats-plays-after-close" className={styles.subheading}>{words.title}</h3>
      <p className={styles.quiet}>{words.hint}</p>
      <table className={styles.table} aria-labelledby="stats-plays-after-close">
        <PlayHead />
        <tbody>
          {report.plays_after_close.map((row) => (
            <tr key={row.play} data-play-after-close={row.play}>
              <th scope="row"><bdi dir="auto">{row.play}</bdi></th>
              <PlayCells row={row} currency={report.currency} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PlayHead() {
  const columns = useWords(STATS_WORDS).plays.columns
  return (
    <thead>
      <tr>
        <th scope="col">{columns.play}</th><th scope="col">n</th><th scope="col">{columns.winRate}</th>
        <th scope="col">{columns.expectancy}</th><th scope="col">{columns.net}</th>
      </tr>
    </thead>
  )
}

/** One row's figures — a play's, a version's, and a play's named after the close: the same cells, so the two tables read alike. */
function PlayCells({ row, currency }: { row: Omit<PlayVersionRow, 'version'>; currency: string }) {
  return (
    <>
      <td className="tabular" data-cell="n">{row.n}</td>
      <td className="tabular" data-cell="win-rate">{formatPct(row.win_bp)}</td>
      <td data-cell="expectancy"><ExpectancyFigure figure={row.expectancy} currency={currency} /></td>
      <td data-cell="net"><MoneyR figure={row.total} currency={currency} /></td>
    </>
  )
}
