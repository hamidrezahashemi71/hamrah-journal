import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../broker-day.ts'
import { CardOutsideSchema } from '../schemas/card-outside.ts'
import { readPlanBlock } from './plan-block.ts'
import { refusalLine } from './plan-block-refusal.ts'
import { ageOfBlock, expiryUnixOf, seedOfBlock, type BlockFacts, type SeedRead } from './plan-block-seed.ts'

/**
 * A read block against the journal's facts (SCAN-2, D-1264, D-1266). Red-proofs, against this file alone: the age worked out from
 * `chat_clock`; a stale block refused; lots rounded to the step.
 */
const NOW = brokerMidnight('2026-12-23') + 10 * 3600
const FACTS: BlockFacts = {
  instruments: [{ symbol: 'XAUUSD', price_scale: 100, lot_step: 1 }, { symbol: 'SPX500', price_scale: 10, lot_step: 10 }],
  setups: [
    { id: 'NONE', name: null, version: null, retired_at: null },
    { id: 'blsh', name: 'BLSH-60', version: '1.0', retired_at: null },
    { id: 'sp1', name: 'SP2L', version: '1.0', retired_at: null },
    { id: 'sp2', name: 'SP2L', version: '2.0', retired_at: null },
    { id: 'old', name: 'Gone', version: '1.0', retired_at: '2026-11-01T10:00:00+03:30' },
  ],
  brokerNow: NOW,
  login: '12345678',
  seenAt: '2026-12-23T08:00:00.000Z',
}
const BASE = ['symbol: XAUUSD', 'side: SHORT', 'entry: 3611.00', 'stop: 3615.40']

function judged(more: readonly string[], facts: Partial<BlockFacts> = {}, base: readonly string[] = BASE): SeedRead {
  const read = readPlanBlock(['HAMRAH-PLAN 2', ...base, ...more, 'END'].join('\n'))
  if (read.read !== 'WHOLE') throw new Error(JSON.stringify(read))
  return seedOfBlock(read.block, { ...FACTS, ...facts })
}
function good(...args: Parameters<typeof judged>): Extract<SeedRead, { ok: true }> {
  const answer = judged(...args)
  if (!answer.ok) throw new Error(JSON.stringify(answer))
  return answer
}
function refused(...args: Parameters<typeof judged>): unknown {
  const answer = judged(...args)
  return answer.ok ? 'READ' : { line: answer.refusal.line, ...answer.refusal.why }
}

describe('a block as a plan form’s opening values', () => {
  it('carries every figure of 2026-12-23’s split exit, and the marker of its text', () => {
    const answer = good([
      'login: 12345678', 'order_type: LIMIT', 'target: 3606.60', 'target_2: 3602.20', 'lots_1: 0.10', 'lots_2: 0.15',
      'expiry_broker: 2026-12-23 11:00:00', 'play: BLSH-60', 'structural_cancel: 3600.00', 'structural_cancel_reason: زیر کف',
      'invalidation_kind: M5_CLOSE_BEYOND', 'invalidation_level: 3612.50', 'note: one', 'note: two', 'scan: 20261223-095845-XAUUSD',
      'read_written_broker: 2026-12-23 09:58:45', 'read_tick_broker: 2026-12-23 09:58:44', 'chat_clock: 2026-12-23T11:29:10+03:30',
    ])
    expect(answer.seed).toEqual({
      symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 361_100, stop_price_scaled: 361_540, target_price_scaled: 360_660, target2_price_scaled: 360_220,
      setup_id: 'blsh', structural_cancel_price_scaled: 360_000, structural_cancel_reason: 'زیر کف', plan_expiry_broker_minute: 660,
      invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 361_250, body: 'one\ntwo',
    })
    expect(answer.lots).toEqual({ total: 25, first: 10 })
    expect(answer.expiryDay).toBe('2026-12-23')
    expect(answer.outside).toMatchObject({ source: 'PLAN_BLOCK', format_version: 2, scan_id: '20261223-095845-XAUUSD', read_tick_broker: '2026-12-23 09:58:44', m1_closed_broker: null, age_seconds: 75, seen_at: FACTS.seenAt })
    expect(CardOutsideSchema.safeParse(answer.outside).success).toBe(true)
  })

  it('leaves out what the block leaves out: no target, no lots, and the play «Main»', () => {
    const answer = good([])
    expect(answer.seed).toMatchObject({ target_price_scaled: null, target2_price_scaled: null, setup_id: 'NONE', plan_expiry_broker_minute: null, body: '' })
    expect([answer.lots, answer.expiryDay, answer.outside.age_seconds]).toEqual([null, null, null])
  })

  it('reads zeros past the symbol’s decimals, as the form does, and refuses a digit there', () => {
    const base = ['symbol: SPX500', 'side: LONG', 'entry: 6942.60', 'stop: 6930']
    expect(good([], {}, base).seed).toMatchObject({ entry_price_scaled: 69_426, stop_price_scaled: 69_300 })
    expect(refused(['target: 6950.65'], {}, base)).toEqual({ line: 6, why: 'DECIMALS', key: 'target', text: '6950.65', decimals: 1 })
  })
})

describe('the facts refuse, with the line', () => {
  it('in his own wording of §189 A18', () => {
    expect(refusalLine({ line: 6, why: { why: 'OFF_STEP', key: 'lots', text: '0.15', step: '0.10' } }, 'fa')).toBe('خط 6: lots روی گام لات این نماد (0.10) نیست: 0.15')
  })

  it('a symbol the account does not define', () => {
    expect(refused([], {}, ['symbol: US500', ...BASE.slice(1)])).toEqual({ line: 2, why: 'NO_SYMBOL', symbol: 'US500' })
  })

  it('a price of zero, and one no figure can hold', () => {
    expect(refused(['target: 0.00'])).toMatchObject({ line: 6, why: 'SIZE', key: 'target' })
    expect(refused([`target: ${'9'.repeat(400)}`])).toMatchObject({ line: 6, why: 'SIZE' })
  })

  it('lots off the symbol’s step, never rounded to it', () => {
    const base = ['symbol: SPX500', 'side: LONG', 'entry: 6942.6', 'stop: 6930.0']
    expect(refused(['lots: 0.15'], {}, base)).toEqual({ line: 6, why: 'OFF_STEP', key: 'lots', text: '0.15', step: '0.10' })
    expect(good(['lots: 0.20'], {}, base).lots).toEqual({ total: 20, first: null })
    expect(refused(['target: 6950', 'target_2: 6960', 'lots_1: 0.10', 'lots_2: 0.05'], {}, base)).toMatchObject({ line: 9, why: 'OFF_STEP', key: 'lots_2' })
  })

  it('a play he has not, one he retired, and a name with two versions', () => {
    expect(refused(['play: Hope'])).toEqual({ line: 6, why: 'NO_PLAY', play: 'Hope' })
    expect(refused(['play: Gone'])).toMatchObject({ why: 'NO_PLAY' })
    expect(refused(['play: SP2L'])).toEqual({ line: 6, why: 'PLAY_VERSIONS', play: 'SP2L' })
    expect(refused(['play: SP2L', 'play_version: 3.0'])).toEqual({ line: 6, why: 'NO_PLAY', play: 'SP2L 3.0' })
    expect(good(['play: SP2L', 'play_version: 2.0']).seed.setup_id).toBe('sp2')
    expect(good(['play: Main']).seed.setup_id).toBe('NONE')
  })

  it('another account’s login, and any login while the account has none', () => {
    expect(refused(['login: 111'])).toEqual({ line: 6, why: 'OTHER_LOGIN', login: '111' })
    expect(refused(['login: 12345678'], { login: null })).toMatchObject({ why: 'OTHER_LOGIN' })
  })

  it('an expiry that has passed, is not on the broker’s today, or cannot be checked', () => {
    expect(refused(['expiry_broker: 2026-12-23 10:00:00'])).toMatchObject({ line: 6, why: 'PASSED' })
    expect(refused(['expiry_broker: 2026-12-22 23:00:00'])).toMatchObject({ why: 'PASSED' })
    expect(refused(['expiry_broker: 2026-12-24 00:00:00'])).toMatchObject({ why: 'NOT_TODAY' })
    expect(refused(['expiry_broker: 2026-12-23 11:00:00'], { brokerNow: null })).toMatchObject({ why: 'NO_CLOCK' })
    expect(good(['expiry_broker: 2026-12-23 10:01:00']).seed.plan_expiry_broker_minute).toBe(601)
  })
})

describe('the age (R4)', () => {
  const read = 'read_written_broker: 2026-12-23 09:00:00'

  it('is the journal’s clock less the snapshot’s own stamp — whatever the chat’s clock says', () => {
    expect(good([read]).outside.age_seconds).toBe(3600)
    expect(good([read, 'chat_clock: 2020-01-01T00:00:00+00:00']).outside.age_seconds).toBe(3600)
  })

  it('is not known without the stamp or without the broker’s clock, and is never guessed', () => {
    expect(good(['chat_clock: 2026-12-23T11:29:10+03:30']).outside.age_seconds).toBeNull()
    expect(good([read], { brokerNow: null }).outside.age_seconds).toBeNull()
  })

  it('refuses nothing, however old, or ahead of the journal’s clock', () => {
    expect(good(['read_written_broker: 2025-01-01 00:00:00']).ok).toBe(true)
    expect(good(['read_written_broker: 2026-12-23 10:00:30']).outside.age_seconds).toBe(-30)
  })
})

describe('what a file’s row is written from', () => {
  const block = (more: readonly string[]) => { const read = readPlanBlock(['HAMRAH-PLAN 2', ...BASE, ...more, 'END'].join('\n')); if (read.read !== 'WHOLE') throw new Error(read.read); return read.block }

  it('the marker’s own age, and the expiry on the broker’s clock; null where the block says neither', () => {
    const one = block(['read_written_broker: 2026-12-23 09:58:45', 'expiry_broker: 2026-12-23 11:00:00'])
    expect([ageOfBlock(one, NOW), expiryUnixOf(one)]).toEqual([75, NOW + 3600])
    expect([ageOfBlock(block([]), NOW), expiryUnixOf(block([]))]).toEqual([null, null])
  })
})
