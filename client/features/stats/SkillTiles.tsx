import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { STATS_WORDS } from './locale/index.ts'
import styles from './Stats.module.css'
import blocks from './StatsBlocks.module.css'

/**
 * **The three skill scores, by month** (amendment D; the owner's rulings Q4 and D1–D5; D-906) — one row of three tiles
 * per month of the range, newest first: each tile its 0–100 score and its n, or its n and «نمونه کم»; «کمترین» on the
 * month's lowest, in words beside it (never colour alone). Nothing more: how a score is made is the DATA_DICTIONARY's.
 */
export function SkillTiles({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const say = words.skills
  return (
    <section className={styles.block} aria-labelledby="stats-skills" data-stats-section="skill-scores">
      <h2 id="stats-skills" className={styles.heading}>{say.title}</h2>
      {report.skills.length === 0 ? <p className={styles.quiet}>{words.none}</p> : report.skills.map((month) => (
        <div key={month.month} className={blocks.month}>
          <h3 className={styles.subheading}><bdi className="tabular" dir="ltr">{month.month}</bdi></h3>
          <ul className={blocks.tiles}>
            {month.tiles.map((tile) => (
              <li key={tile.skill} className={tile.lowest ? `${blocks.tile} ${blocks.lowest}` : blocks.tile} data-cell="skill" data-skill={tile.skill}>
                <span className={blocks.tileName}>{say.name[tile.skill]}</span>
                {tile.score === null ? <span className={styles.small}>{words.small}</span> : <span className={`${blocks.score} tabular`}>{tile.score}</span>}
                <span className="tabular">n {tile.n}</span>
                {tile.lowest && <span className={blocks.lowestWord}>{say.lowest}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
