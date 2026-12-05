import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { filesUnder, ROOT } from '../../shared/source-files.ts'
import { withoutComments } from './token-sheet.ts'

/**
 * **A money colour is drawn only where money is meant** (THEME-1, D-1022).
 *
 * Until «طلوع» the loss colour was also every error's: a refusal, a ✖ gate row, the danger button, a failed piece, a
 * stop moved away from the entry. One colour could serve both while it was red in every theme. A theme whose loss is
 * gold made the two meanings visible — an error in that gold reads as money — so what says no took a token of its own,
 * `--danger`, which is the loss colour in dark and light (nothing moved there) and the chart's red in «طلوع».
 *
 * This holds the split: `var(--loss)` and `var(--profit)` appear only in the sheets below, each named for what it
 * draws. A new error written with `--loss` is red here, not gold on his screen in one theme. Written before the sweep
 * and seen red on the unswept tree, listing exactly the error uses.
 */
const MONEY_SHEETS: Readonly<Record<'--loss' | '--profit', readonly string[]>> = {
  '--loss': [
    'client/design/Money.module.css', // the one renderer of money (`formatMinor`)
    'client/features/journal/DayTabs.module.css', // a day's tab tinted by its net
    'client/features/journal/MonthHeader.module.css', // the month's net
    'client/features/day-context/ContextToggle.module.css', // the market's fall, pressed DOWN — as his chart's falling candle
    'client/features/day-results/DayResults.module.css', // «کارنامهٔ روز»: the day's R and its change, each by its own sign (D-1158)
  ],
  '--profit': [
    'client/design/Money.module.css',
    'client/features/journal/DayTabs.module.css',
    'client/features/journal/MonthHeader.module.css',
    'client/features/day-context/ContextToggle.module.css', // the market's rise, pressed UP
    'client/features/cards/kinds/trade/stops/StopLines.module.css', // a stop past the entry: profit locked in
    'client/features/position-feed/PositionFeed.module.css', // the same lock, in the feed
    'client/features/day-results/DayResults.module.css',
  ],
}

describe('a money colour is drawn only where money is meant', () => {
  const sheets = filesUnder('client', ['.css']).filter((path) => !path.endsWith('client/design/tokens.css'))

  it('there are stylesheets to scan, so an empty walk cannot pass for a clean one', () => {
    expect(sheets.length).toBeGreaterThan(10)
  })

  it.each(Object.entries(MONEY_SHEETS))('var(%s) only in its money sheets', (token, allowed) => {
    const pattern = new RegExp(`var\\(\\s*${token}\\s*[,)]`, 'u')
    const outside = sheets.filter((path) => !allowed.includes(path) && pattern.test(withoutComments(readFileSync(join(ROOT, path), 'utf8'))))
    expect(outside, `${token} outside money — what says no is --danger (D-1022)`).toEqual([])
  })

  it.each(Object.entries(MONEY_SHEETS))('every sheet named for %s still draws it', (token, allowed) => {
    const pattern = new RegExp(`var\\(\\s*${token}\\s*[,)]`, 'u')
    const stale = allowed.filter((path) => !pattern.test(withoutComments(readFileSync(join(ROOT, path), 'utf8'))))
    expect(stale, 'a sheet that no longer draws money leaves the list').toEqual([])
  })
})
