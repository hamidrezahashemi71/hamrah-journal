import type { HypoPlayRow, HypoVersionRow } from '../../../shared/schemas/stats-expectancy.ts'
import { scaledRatio, shareBp } from './arithmetic.ts'
import { meanInterval } from './bootstrap.ts'
import { bySpelling, groupBy, playKey } from './plays.ts'
import { StatsRefused } from './read-cells.ts'
import type { PlanRow } from './rows.ts'

/**
 * **The missed plans per play — hypothetical, apart from every real figure** (PLAY-1A 1.4, D-994). The owner's brief:
 * "a MISSED plan carries its play too. Candidates are measured this way … n, win rate, expectancy in R. Real and
 * hypothetical figures are never summed."
 *
 * Of the range's plans he marked «از دست رفت», by `setup_name` (`Main` the built-in play, null never tagged), the versions
 * under each named play: n; GREEN-3's verdicts counted, `unread` while none is in; the win rate target ÷ (target + stop),
 * null with neither; and the mean of `hypo_r` (TARGET the plan's own R:R, STOP −1, the rest unknown — never 0) over the
 * `r_n` that have one, ÷ r_n half away from zero, with the 95 % interval of an expectancy — `meanInterval` unchanged, over
 * the plans in the order the dataset gives them (the same journal, the same interval). No money, no row of the real
 * tables, nothing read from a trade. Most missed first; ties by the spelling, never-tagged last.
 *
 * **A two-target plan is in no mean** (D-1248; the owner's ruling of 2026-12-26, until MISSED-T2-1): its R is empty once its first
 * target was reached, so its −1 alone would count the losses and not the wins. It stays in n and its verdict in the counts.
 */
const VERDICT = { TARGET: 'target_n', STOP: 'stop_n', NEITHER: 'neither_n', AMBIGUOUS: 'ambiguous_n' } as const

export function missedPlaysOf(plans: readonly PlanRow[]): HypoPlayRow[] {
  const missed = plans.filter((plan) => plan.missed_at !== null)
  const rows = [...groupBy(missed, (plan) => playKey(plan.setup_name, plan.setup_version))].flatMap(([, ofPlay]) => {
    const play = ofPlay[0]?.setup_name ?? null
    const figures = hypoOf(ofPlay)
    if (figures === null) return []
    const versions = [...groupBy(ofPlay.filter((plan) => plan.setup_version !== null), (plan) => plan.setup_version ?? '')].flatMap(([version, ofVersion]) => {
      const own = hypoOf(ofVersion)
      return own === null ? [] : [{ version, ...own }]
    })
    return [{ play, ...figures, versions: versions.sort((a, b) => b.n - a.n || bySpelling(a.version, b.version)) }]
  })
  return rows.sort((a, b) => b.n - a.n || bySpelling(a.play, b.play))
}

function hypoOf(plans: readonly PlanRow[]): Omit<HypoVersionRow, 'version'> | null {
  if (plans.length === 0) return null
  const counted = { target_n: 0, stop_n: 0, neither_n: 0, ambiguous_n: 0, unread_n: 0 }
  for (const plan of plans) {
    const verdict = plan.hypo_outcome
    if (verdict !== null && !Object.hasOwn(VERDICT, verdict)) throw new StatsRefused(`a missed plan's verdict ${verdict} is none of GREEN-3's four`) // data-integrity-reviewer note 10
    counted[verdict === null ? 'unread_n' : VERDICT[verdict as keyof typeof VERDICT]] += 1
  }
  const known = plans.flatMap((plan) => (plan.two_targets || plan.hypo_r_hundredths === null ? [] : [plan.hypo_r_hundredths]))
  const sum = known.reduce((total, r) => total + r, 0)
  const interval = meanInterval(known)
  return {
    n: plans.length,
    ...counted,
    win_bp: shareBp(counted.target_n, counted.target_n + counted.stop_n),
    r_n: known.length,
    r_mean_hundredths: known.length === 0 ? null : scaledRatio(sum, 1, known.length),
    r_low_hundredths: interval?.low ?? null,
    r_high_hundredths: interval?.high ?? null,
  }
}
