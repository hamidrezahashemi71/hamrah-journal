import { describe, expect, it } from 'vitest'

import { block, html, REPORT, rWithoutMoney, text } from './stats-fixture.ts'

/**
 * **PLAY-1A on «آمار», as drawn** (D-991, D-994). Pure helpers + static markup (D-034). Red-proofs, each against this file
 * alone: a play's versions drawn above it, or not at all; the missed table drawn with money; its caption dropped.
 */
const cells = (row: string): string[] => [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => text(cell[1] ?? ''))

describe('by play — the name, its versions under it', () => {
  it('draws each version on the row under its name, after it, and none under «Main» or the never-tagged', () => {
    const plays = block('plays')
    const order = [...plays.matchAll(/<tr[^>]*data-play(?:-version)?="([^"]*)"/g)].map((match) => match[0].includes('data-play-version') ? `v${match[1] ?? ''}` : match[1])
    expect(order).toEqual(['SP2L', 'v1.0', 'v1.1', 'Main', ''])
    const v10 = plays.match(/<tr[^>]*data-play-version="1.0"[^>]*>([\s\S]*?)<\/tr>/)?.[1] ?? ''
    expect(cells(v10).slice(0, 3)).toEqual(['v1.0', '5', '60.00%'])
    expect(plays).toMatch(/<tr class="[^"]*version[^"]*" data-play-version="1.1"/)
  })
})

describe('the missed plans per play — hypothetical, apart', () => {
  const table = (markup = html()): string => block('missed', markup).split('data-missed-plays')[1] ?? ''

  it('says it is hypothetical and never added to the real trades, under the missed line', () => {
    expect(text(block('missed'))).toContain('2 missed — to the target 1')
    expect(text(table())).toContain('By play — hypothetical: had I taken them. Never added to the real trades.')
    expect(text(table(html(REPORT, 'fa')))).toContain('فرضی: اگر گرفته بودم. هرگز با معامله‌های واقعی جمع نمی‌شود.')
  })

  it('draws n, target, stop, the win rate over those two and the mean R with its n — no money anywhere in it', () => {
    const row = table().match(/<tr[^>]*data-missed-play="T-3ID"[^>]*>([\s\S]*?)<\/tr>/)?.[1] ?? ''
    expect(cells(row)).toEqual(['T-3ID', '2', '1', '0', '100.00%', '+2.00Rn 2 · with an R 1R unknown: 1small sample'])
    expect(cells(table().match(/<tr[^>]*data-missed-play-version="0.1"[^>]*>([\s\S]*?)<\/tr>/)?.[1] ?? '')[0]).toBe('v0.1')
    expect(table()).not.toContain('USD')
    // R5's one named exception (the schema's in `report.test.ts`): walked, the table's R's are R's alone — and cut out by
    // name, nothing else on the page is.
    expect(rWithoutMoney(html(), 'walk')).toEqual(['+2.00Rn 2 · with an R 1R unknown: 1small sample', '+2.00Rn 2 · with an R 1R unknown: 1small sample'])
    expect(rWithoutMoney(html())).toEqual([])
  })

  it('says when nothing has been decided yet, and draws no table with no missed plan', () => {
    const undecided = { ...REPORT.missed_plays[0], target_n: 0, unread_n: 2, win_bp: null, r_n: 0, r_mean_hundredths: null, versions: [] }
    const markup = html({ ...REPORT, missed_plays: [undecided as (typeof REPORT.missed_plays)[number]] })
    const row = table(markup).match(/<tr[^>]*data-missed-play="T-3ID"[^>]*>([\s\S]*?)<\/tr>/)?.[1] ?? ''
    expect(cells(row).slice(4)).toEqual(['—', 'none has reached its target or its stop yet'])
    // Two-target plans alone (D-1248): one reached its target, and no mean holds its R — never «none has reached».
    const twoTargets = html({ ...REPORT, missed_plays: [{ ...undecided, target_n: 1, unread_n: 1, win_bp: 10_000 } as (typeof REPORT.missed_plays)[number]] })
    expect(cells(table(twoTargets).match(/<tr[^>]*data-missed-play="T-3ID"[^>]*>([\s\S]*?)<\/tr>/)?.[1] ?? '').slice(4)).toEqual(['100.00%', 'R unknown: 2'])
    expect(block('missed', html({ ...REPORT, missed_plays: [] }))).not.toContain('data-missed-plays')
  })
})
