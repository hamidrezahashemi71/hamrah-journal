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
  'shared/schemas/card-input.ts': 'kept out of every request',
  'shared/schemas/card-rules.ts': 'a price needs its symbol (0003\'s rule) — a check, no arithmetic',
  'shared/card-kinds/trade.ts': 'the kind declares them',
  'server/repository/card-columns.ts': 'the column list',
  'server/repository/card-stops.ts': 'the blank-only write',
  'server/test-support/fixtures.ts': 'test rows',
  'shared/day-sync/proposal.ts': 'the stop row\'s columns',
  'shared/day-sync/stop-rows.ts': 'the columns the sync proposes',
  'client/features/cards/kinds/trade/stops/stopLines.ts': 'the card\'s labelled lines',
  'client/features/day-sync/SyncStops.tsx': 'the preview\'s lines',
  'client/features/cards/kinds/trade/outcome/OutcomeLine.tsx': 'the outcome line prints the stop at close — R is shared/trade-outcome.ts\'s, which must stay off this list',
}

const naming = SCANNED_DIRECTORIES
  .flatMap((directory) => sourceFilesUnder(directory))
  .filter((file) => !file.endsWith('.test.ts'))
  .filter((file) => SHOWN_ONLY.test(readFileSync(join(ROOT, file), 'utf8')))
  .sort()

describe('the shown-only stops', () => {
  it('are named only where they are stored, carried or shown', () => {
    expect(naming.filter((file) => !(file in ALLOWED))).toEqual([])
  })

  it('are still named by every file on the list, so the list cannot rot into a blanket pass', () => {
    expect(Object.keys(ALLOWED).filter((file) => !naming.includes(file))).toEqual([])
  })

  it('are never named by the risk arithmetic or the card\'s position line', () => {
    for (const file of ['shared/risk.ts', 'client/features/cards/risk/PositionSummary.tsx', 'client/features/cards/risk/recompute.ts']) {
      expect(SHOWN_ONLY.test(readFileSync(join(ROOT, file), 'utf8')), file).toBe(false)
    }
  })
})
