import { describe, expect, it } from 'vitest'

import type { WatchFacts } from '../../../shared/watch/view.ts'
import { morningSections } from './prep-text.ts'
import { watchSection } from './watch-text.ts'

/**
 * **day.md's `## Watch`** (WATCH-1, D-955) — pinned whole, each verdict, and nowhere it has nothing to say.
 *
 * Red-proofs, each a mutation of `watch-text.ts` run against this file alone, each red: the missed day's last line dropped;
 * OPEN written as a section; the proposal's word inverted.
 */
const facts = (over: Partial<WatchFacts> = {}): WatchFacts => ({
  state: 'FULL', from: '09:30', to: '15:13', detector_minutes: 282, detector_of: 282, proposal: true, clock_reads: 1, ...over,
})
const CLOCK = '- Broker clock readings: 1 — taken on a deals read, not each minute, so 0 does not mean the journal was off.'

describe('the section', () => {
  it('a fully watched day', () => {
    expect(watchSection(facts())).toEqual([
      '## Watch (SIG-A shadow pass)',
      '',
      'When this file was written, the journal had watched this day: full.',
      '',
      '- MetaTrader read by the pass: 09:30–15:13 broker time (its window is 09:30–15:13).',
      '- The 09:30 context proposal: present.',
      '- Detector minutes covered: 282 of 282 (10:32–15:13 broker time).',
      CLOCK,
      '',
    ])
  })

  it('a partial day says its list may be short', () => {
    expect(watchSection(facts({ state: 'PARTIAL', from: '13:00', detector_minutes: 134, proposal: true }))).toEqual([
      '## Watch (SIG-A shadow pass)',
      '',
      'When this file was written, the journal had watched this day: partial.',
      '',
      '- MetaTrader read by the pass: 13:00–15:13 broker time (its window is 09:30–15:13).',
      '- The 09:30 context proposal: present.',
      '- Detector minutes covered: 134 of 282 (10:32–15:13 broker time).',
      CLOCK,
      '- The detector did not read every minute live: this day\'s signal list may be short of what the market gave.',
      '',
    ])
  })

  it('a missed day says that "no signal" is not a quiet market', () => {
    expect(watchSection(facts({ state: 'NONE', from: null, to: null, detector_minutes: 0, proposal: false, clock_reads: 0 }))).toEqual([
      '## Watch (SIG-A shadow pass)',
      '',
      'When this file was written, the journal had watched this day: none.',
      '',
      '- MetaTrader read by the pass: none in its window, 09:30–15:13 broker time.',
      '- The 09:30 context proposal: absent.',
      '- Detector minutes covered: 0 of 282 (10:32–15:13 broker time).',
      '- Broker clock readings: 0 — taken on a deals read, not each minute, so 0 does not mean the journal was off.',
      '- No signal list exists for this day: "no signal" here means not watched, not a quiet market.',
      '',
    ])
  })

  it('nothing on a weekend, before the first watched day, or for an account never watched', () => {
    expect(watchSection({ state: 'OPEN' })).toEqual([])
    expect(watchSection(null)).toEqual([])
    expect(watchSection(undefined)).toEqual([])
  })

  it('follows the routine and the prep in the day’s morning', () => {
    const lines = morningSections({ routine: null, prep: [], watch: facts() }, (at) => at)
    expect(lines[0]).toBe('## Watch (SIG-A shadow pass)')
  })
})
