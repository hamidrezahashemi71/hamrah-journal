import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, SCANNED_DIRECTORIES, sourceFilesUnder } from '../source-files.ts'

/**
 * **"Seen at startup" and "stop at close" never feed risk or R:R** (day 23C-2, Addendum A; `scope-warden`'s binding
 * condition). Risk is computed from the stop when set alone: a stop moved to break-even, read as the stop, would record
 * a trade that risked nothing (D-299).
 *
 * The guarantee is where the four columns are allowed to be **named at all**. Every source file that names one is on
 * the list below, and each is a place that stores, carries or shows them: the schema, the migration's columns, the
 * sync that writes them, the lines that draw them. None of them computes a figure. A new file naming one — a risk
 * helper, a statistic — fails here, and adding it to the list is the review's question: does it compute from them?
 *
 * Tests are not scanned: a test names them to prove exactly this.
 */

const SHOWN_ONLY = /\b(?:startup|close)_(?:stop|target)_scaled\b/

/** The files allowed to name them, and what each does with them. Never a file that computes risk, R:R or money. */
const ALLOWED: Readonly<Record<string, string>> = {
  'shared/schemas/card.ts': 'the row',
  'shared/schemas/card-kind-columns.ts': 'the row\'s kind-conditional columns, moved out of card.ts whole (FIELD-1D)',
  'shared/schemas/card-input.ts': 'kept out of every request',
  'shared/schemas/card-blanks.ts': 'blank on every card a request creates — moved whole out of card-input.ts (PLAYS-1C)',
  'shared/schemas/card-rules.ts': 'a price needs its symbol (0003\'s rule) — a check, no arithmetic',
  'shared/card-kinds/trade.ts': 'the kind declares them',
  'server/repository/card-columns.ts': 'the column list',
  'shared/card-revisions/fields.ts': 'the history’s watched columns — a list of names, no arithmetic (FIELD-1E)',
  'shared/card-revisions/labels.ts': 'the history’s names for them — words, no arithmetic (FIELD-1E)',
  'server/repository/card-stops.ts': 'the blank-only write',
  'server/test-support/fixtures.ts': 'test rows',
  'shared/day-sync/proposal.ts': 'the stop row\'s columns',
  'shared/day-sync/stop-rows.ts': 'the columns the sync proposes',
  'client/features/cards/kinds/trade/stops/stopLines.ts': 'the card\'s labelled lines',
  'client/features/day-sync/SyncStops.tsx': 'the preview\'s lines',
  'client/features/cards/kinds/trade/outcome/OutcomeLine.tsx': 'the outcome line prints the stop at close — R is shared/trade-outcome.ts\'s, which must stay off this list',
  // The one file that computes from them (EXIT-PRICE part 1, D-462), and what it computes is neither risk, R:R nor
  // money: a price difference between an exit and the level it was a fill of. Shown, stored nowhere.
  'shared/exit-slippage.ts': 'slippage — the exit price against the stop or target at close; a price difference, never risk, R or money',
  // STOP-HIST-1 (D-571): compared with the last recorded move, and drawn as the «ثبت نشده» step when they differ. The R
  // beside each step is its distance over the stop when set — the trade's risk, R and R:R stay trade-outcome.ts's.
  'shared/level-moves/timeline.ts': 'the stop history\'s last word — equal to the last move, or a step the recorder missed; never the trade\'s risk or R',
  // PLAYS-1C (D-1001): a stop seen only at startup or at close tells «استاپ بعداً گذاشته شد — زمانش دیده نشد» from
  // «بدون استاپ» — whether one was seen, never its price; the risk and the R stay trade-outcome.ts's.
  'shared/r-basis.ts': 'why a trade has no R — whether a startup or close stop was seen at all; no arithmetic on it',
}

/**
 * **A `#result`'s exit facts are not money** (0024, EXIT-PRICE part 1 — the owner's item 5). The price, its scale and
 * the reason never enter the balance, P/L or R: the files that compute those must never name them. A second list on
 * the same mechanism, not an addition to the one above.
 */
const EXIT_FACTS = /\bexit_(?:price_scaled|price_scale|reason)\b/
const MONEY_AND_R = [
  'shared/risk.ts', 'shared/trade-outcome.ts', 'shared/money.ts', 'shared/card-kinds/balance.ts', 'shared/card-kinds/types.ts',
  'server/domain/balance.ts', 'client/features/cards/risk/PositionSummary.tsx', 'client/features/cards/risk/recompute.ts',
]

const naming = SCANNED_DIRECTORIES
  .flatMap((directory) => sourceFilesUnder(directory))
  .filter((file) => !file.endsWith('.test.ts'))
  .filter((file) => SHOWN_ONLY.test(readFileSync(join(ROOT, file), 'utf8')))
  .sort()

describe('the shown-only stops', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('are named only where they are stored, carried or shown', () => {
    expect(naming.filter((file) => !(file in ALLOWED))).toEqual([])
  }, 60_000)

  it('are still named by every file on the list, so the list cannot rot into a blanket pass', () => {
    expect(Object.keys(ALLOWED).filter((file) => !naming.includes(file))).toEqual([])
  }, 60_000)

  it('are never named by the risk arithmetic or the card\'s position line', () => {
    for (const file of ['shared/risk.ts', 'client/features/cards/risk/PositionSummary.tsx', 'client/features/cards/risk/recompute.ts']) {
      expect(SHOWN_ONLY.test(readFileSync(join(ROOT, file), 'utf8')), file).toBe(false)
    }
  })
})

describe('a result’s exit price, its scale and its reason', () => {
  it('are never named by the balance, the P/L, R or the risk arithmetic', () => {
    for (const file of MONEY_AND_R) expect(EXIT_FACTS.test(readFileSync(join(ROOT, file), 'utf8')), file).toBe(false)
  })

  it('are named somewhere — by the kind that declares them — so the pattern is not one that matches nothing', () => {
    expect(EXIT_FACTS.test(readFileSync(join(ROOT, 'shared/card-kinds/result.ts'), 'utf8'))).toBe(true)
  })
})

/**
 * **A `#trade`'s excursion is not money either** (0026, EXIT-PRICE part 2 — the owner's item 5). The two levels, the
 * average exit and the timeframe never enter the balance, P/L or R-result: the same files must never name them. MFE
 * and MAE "in R" are `shared/excursion.ts`'s own arithmetic — a price move over the stop distance — and that file is
 * not `shared/trade-outcome.ts`, which owns the R of what he made and stays off both lists.
 */
const EXCURSION = /\b(?:mfe_price_scaled|mae_price_scaled|avg_exit_price_scaled|excursion_timeframe)\b/

describe('a trade’s most favourable and most adverse level, its average exit and their timeframe', () => {
  it('are never named by the balance, the P/L, R or the risk arithmetic', () => {
    for (const file of MONEY_AND_R) expect(EXCURSION.test(readFileSync(join(ROOT, file), 'utf8')), file).toBe(false)
  })

  it('are named somewhere — by the file that derives from them — so the pattern is not one that matches nothing', () => {
    expect(EXCURSION.test(readFileSync(join(ROOT, 'shared/excursion.ts'), 'utf8'))).toBe(true)
  })
})
