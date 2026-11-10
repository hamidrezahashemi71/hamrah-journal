import { describe, expect, it } from 'vitest'

import type { Direction } from '../schemas/primitives.ts'
import { M1_SECONDS } from './bars.ts'
import { detectSp2l } from './detect.ts'
import { diffHits, microOf, type JournalHit, type ReferenceHit } from './diff.ts'
import { PRICE_SCALE, readOctoberBars, readReferenceHits, readTrades, type ReferenceHit as ReferenceRow } from './fixtures/read-fixtures.ts'

/**
 * **The Python-vs-journal diff on SIG-A's fixture is empty** (SIG-C-SHADOW item 2, D-952). His October FeneFX file through
 * the journal's detector against `reference_hits.py`'s 201 hits, and against the 60 rows of
 * `XAUUSD_M1_202610050105_202610211918_sp2l_trades.csv` (the hits his backtest went on to trade, D-854): nothing but the
 * 141 hits his trade loop never reached. Then each kind of difference the diff can name, made on purpose.
 */

const minuteOf = (stamp: string): number => Date.UTC(
  Number(stamp.slice(0, 4)), Number(stamp.slice(5, 7)) - 1, Number(stamp.slice(8, 10)), Number(stamp.slice(11, 13)), Number(stamp.slice(14, 16)),
) / 1000
const referenceOf = (row: ReferenceRow): ReferenceHit => ({ signal_time: minuteOf(row.signal_t), side: row.side as Direction, e1_micro: microOf(row.e1), sl_micro: microOf(row.sl) })

describe('the Python-vs-journal hit diff (SIG-C-SHADOW, D-952)', () => {
  const bars = readOctoberBars()
  const journal: readonly JournalHit[] = detectSp2l(bars, (bars.at(-1)?.time ?? 0) + M1_SECONDS)
  const reference = readReferenceHits().map(referenceOf)

  it('is empty on the October file against the reference\'s 201 hits', () => {
    expect(reference).toHaveLength(201)
    expect(diffHits(journal, reference, PRICE_SCALE)).toEqual([])
  })

  it('finds every one of the 60 traded rows, E1 exact and SL within a tick — the rest are hits his loop never traded', () => {
    const trades = readTrades().map(referenceOf)
    expect(trades).toHaveLength(60)
    const mismatches = diffHits(journal, trades, PRICE_SCALE)
    expect(mismatches.filter((one) => one.what !== 'ONLY_JOURNAL')).toEqual([])
    expect(mismatches).toHaveLength(201 - 60)
  })

  it('names a hit moved a minute, an E1 a tick off, and a stop a tick inside the rule\'s', () => {
    const [first, second, third] = journal as [JournalHit, JournalHit, JournalHit]
    const inward = first.side === 'LONG' ? 1 : -1
    const changed = [{ ...first, sl_scaled: first.sl_scaled + inward }, { ...second, e1_scaled: second.e1_scaled + 1 }, { ...third, signal_time: third.signal_time + M1_SECONDS }, ...journal.slice(3)]
    expect(diffHits(changed, reference, PRICE_SCALE).map((one) => one.what)).toEqual(['SL', 'E1', 'ONLY_REFERENCE', 'ONLY_JOURNAL'])
  })
})
