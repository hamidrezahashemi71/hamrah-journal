import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from './source-files.ts'

/**
 * **A risk typed afterwards is kept apart** (PLAYS-1C, D-1003; his PLAY-1A Q1: "every R figure stays on recorded stops;
 * the typed-later trades get their own line, never mixed in"). R is net over the risk of the stop when set, and every
 * figure computed from it — the trade's own R, the expectancy, the per-play rows, the rolling and daily R, `v_days.r_sum`
 * — must never be handed the typed one. `shown-only-stops.test.ts`'s mechanism: the guarantee is where the names may
 * appear at all. Every non-test source file that names the typed risk is on the list below with what it does with it;
 * the R paths are named apart and must never name it. A new file naming it fails here, and adding it is the review's
 * question: does it compute an R that is not the typed line's own?
 *
 * Tests are not scanned: a test names it to prove exactly this (`typed-risk-apart.integration.test.ts` types a risk and
 * finds every recorded-stop figure unchanged). Red-proof, against this file alone: `r_typed` read in `stats/plays.ts`.
 */
const NAMED = /\brisk_typed|\br_typed\b|\btyped_later_r_hundredths\b/

const ALLOWED: Readonly<Record<string, string>> = {
  // The column, as the row, the request and the history carry it — no arithmetic.
  'shared/schemas/typed-risk.ts': 'the two columns, their pair, and the press\'s request and answer',
  'shared/schemas/card-input.ts': 'kept out of the create and the patch',
  'shared/schemas/card-blanks.ts': 'blank on every card a request creates',
  'shared/card-revisions/fields.ts': 'the history watches the amount, not its moment — names only',
  'shared/card-revisions/labels.ts': 'the history\'s word for it',
  'server/repository/card-columns.ts': 'the column list',
  'server/repository/card-never-updated.ts': 'out of the repository\'s UPDATE (NEVER_UPDATED)',
  'server/repository/card-refusals.ts': 'a create carrying one is refused, but a restore\'s',
  'server/test-support/fixtures.ts': 'test rows',
  'server/test-support/cards-before-0026.ts': 'a card as the table held it before 0071',
  // Its one writer, and the rule it writes by.
  'shared/typed-risk.ts': 'when it may be typed and taken back — reads the recorded R, never makes one',
  'server/repository/card-risk-typed.ts': 'the press and its undo',
  'server/http/typed-risk-routes.ts': 'the press\'s two routes',
  // The R it gives, each in a place of its own.
  'server/analytics/columns/trades.ts': 'the export\'s risk_typed and r_typed columns, documented apart from r',
  'server/analytics/derive/trades.ts': 'r_typed, its own cell — r and risk_at_entry are tradeFacts\' and initialRiskMinor\'s, untouched',
  'server/domain/stats/rows.ts': 'reads r_typed into a field of its own name, never into r_hundredths',
  'server/domain/stats/report.ts': 'the typed-later line alone — expectancyOf over those trades, apart',
  'server/domain/stats/formulas.ts': 'the dictionary\'s sentence for that line',
  // «تکمیل داده‌ها»'s second section — each trade with no R, and the typed one shown as typed.
  'server/domain/stats/completion.ts': 'the rows with no R — the typed risk and its R read from their own cells, shown',
  'shared/schemas/completion.ts': 'that row\'s shape — the typed risk, its R and its moment',
  'client/features/completion/noR.ts': 'the box\'s preview of the R an amount gives — r\'s own rounding, drawn, never stored or summed',
  'client/features/completion/TypedRiskBox.tsx': 'the press\'s box and strip — the answer\'s moment, shown on the row',
}

/** The R paths: what a recorded stop's R is, and every figure made from it. Never a name of the typed risk. */
const NEVER = [
  'shared/trade-outcome.ts', 'shared/risk.ts', 'server/domain/balance.ts', 'server/domain/day-review/trades.ts',
  'server/domain/stats/expectancy.ts', 'server/domain/stats/plays.ts', 'server/domain/stats/rolling.ts', 'server/domain/stats/daily.ts',
  'server/domain/stats/arithmetic.ts', 'server/domain/stats/bootstrap.ts', 'server/analytics/derive/plans-and-days.ts',
]

const naming = SCANNED_DIRECTORIES
  .flatMap((directory) => sourceFilesUnder(directory))
  .filter((file) => !file.endsWith('.test.ts') && !file.endsWith('.test.tsx'))
  .filter((file) => NAMED.test(readFileSync(join(ROOT, file), 'utf8')))

describe('a risk typed afterwards, kept apart', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('is named only where it is stored, written, carried or drawn — each with its reason', () => {
    expect(naming.filter((file) => !(file in ALLOWED))).toEqual([])
  }, 60_000)

  it('names no file that no longer names it', () => {
    expect(Object.keys(ALLOWED).filter((file) => !naming.includes(file))).toEqual([])
  }, 60_000)

  it('is never named on an R path — the trade’s R, the expectancy, a play, a window, a day', () => {
    for (const file of NEVER) {
      expect(readFileSync(join(ROOT, file), 'utf8'), file).not.toMatch(NAMED)
      expect(Object.keys(ALLOWED)).not.toContain(file)
    }
  })
})
