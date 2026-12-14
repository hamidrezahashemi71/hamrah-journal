import { describe, expect, it } from 'vitest'

import { block, expectancy, html, pair, REPORT, rWithoutMoney, text } from './stats-fixture.ts'

/**
 * **«پلی پس از بستن» on «آمار», as drawn** (SETUP-BULK-1, D-1188; D-034: static markup). Red-proofs, each against this file
 * alone: the second table drawn with no row; its money drawn outside the page's veil.
 */
const LATE: (typeof REPORT)['plays_after_close'] = [
  { play: 'BLSH-60', n: 51, wins_n: 30, win_bp: 5882, expectancy: expectancy(51, 214, 50, 43, -10, 96), total: pair(10_914, 2_150, 50) },
  { play: 'Main', n: 1, wins_n: 0, win_bp: 0, expectancy: expectancy(1, -147, 1, -50, null, null), total: pair(-147, -50, 1) },
]
const marked = { ...REPORT, plays_after_close: LATE }
const cells = (row: string): string[] => [...row.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((cell) => text(cell[1] ?? ''))

describe('the second table under the per-play one', () => {
  it('is not drawn at all while every play was named at trade time', () => {
    expect(REPORT.plays_after_close).toEqual([])
    expect(html()).not.toContain('data-plays-after-close')
  })

  it('stands in the same block after the first, with its heading, its one line of why, and the same columns', () => {
    const plays = block('plays', html(marked))
    expect(plays.indexOf('data-plays-after-close')).toBeGreaterThan(plays.indexOf('data-play=""'))
    const second = plays.split('data-plays-after-close')[1] ?? ''
    expect(text(second)).toContain('Play named after the closeThese trades got their play after they closed — not evidence the play was chosen before the trade.')
    const heads = (markup: string): string[] => [...markup.matchAll(/<th scope="col">([^<]*)<\/th>/g)].map((head) => head[1] ?? '')
    expect(heads(second)).toEqual(heads(plays.split('data-plays-after-close')[0] ?? ''))
    const row = second.match(/<tr[^>]*data-play-after-close="BLSH-60"[^>]*>([\s\S]*?)<\/tr>/)?.[1] ?? ''
    expect(cells(row).slice(0, 3)).toEqual(['BLSH-60', '51', '58.82%'])
    expect(rWithoutMoney(html(marked))).toEqual([])
  })

  it('says it in Farsi with the owner’s word for a play', () => {
    const plays = text(block('plays', html(marked, 'fa')))
    expect(plays).toContain('پلی پس از بستن')
    expect(plays).toContain('پلی این معامله‌ها بعد از بسته شدن تعیین شد — شاهدِ انتخابِ پیش از معامله نیستند.')
  })

  it('draws no money while the page’s money is veiled, as the first table does', () => {
    const second = (money: 'shown' | 'veiled'): string => text(block('plays', html(marked, 'en', money)).split('data-plays-after-close')[1] ?? '')
    expect(second('shown')).toContain('109.14')
    expect(second('veiled')).not.toContain('109.14')
    expect(second('veiled')).not.toContain('USD')
  })
})

describe('the mark beside the play, and the cells’ word', () => {
  it('says «after the close» beside the play of such a trade in the trade table, and nothing beside another', () => {
    const [first, ...rest] = REPORT.trades
    if (first === undefined) throw new Error('the fixture holds a trade')
    const trades = block('trades', html({ ...REPORT, trades: [{ ...first, setup_named_after_close: true }, ...rest] }))
    expect([...trades.matchAll(/<td data-cell="setup">([\s\S]*?)<\/td>/g)].map((cell) => text(cell[1] ?? ''))).toEqual(['SP2L v1.0 after the close', 'Not tagged'])
    expect(block('trades')).not.toContain('data-after-close')
  })

  it('names the play dimension’s cell in words, never by its key', () => {
    const small = [{ dimension: 'setup' as const, key: 'AFTER_CLOSE', amount: { n: 3, sum: pair(300, 60, 3), per_trade: pair(100, 20, 3) } }]
    expect(text(html({ ...REPORT, small }))).toContain('Play named after the close')
    expect(html({ ...REPORT, small })).not.toContain('>AFTER_CLOSE<')
  })
})
