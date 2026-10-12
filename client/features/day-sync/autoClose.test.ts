import { describe, expect, it } from 'vitest'

import type { DaySyncAnswer } from '../../../server/http/day-sync.ts'
import { AUTO_CLOSE_MS, offersNothing } from './autoClose.ts'

/**
 * **When a sync panel may close by itself** (UX-5 item B1, D-501): only when the preview offers nothing at all. Every
 * other state is something to read or to answer, and stays.
 *
 * Red-proofs, each run against this file alone: each of the five lengths taken out of the sum in turn (its own row of
 * the table went red); the `clock_from` condition removed; the reading's state not asked (an unreadable answer) — seven.
 */
type Proposal = Extract<NonNullable<DaySyncAnswer['proposal']>, { ok: true }>

const EMPTY: Proposal = { ok: true, rows: [], synced: [], refused: [], closures: [], stops: [], plan_links: [], clock_from: null }
const read = (proposal: DaySyncAnswer['proposal']): DaySyncAnswer => ({
  connector_url: 'http://127.0.0.1:18813', reading: { state: 'present', account: { number: 96_938, company: 'FeneFX' } }, proposal, fingerprint: 'f'.repeat(64),
})
/** One of anything: the function counts, it never reads a row. */
const one = <Row>(): readonly Row[] => [{} as Row]

describe('a preview that offers nothing', () => {
  it('is one that was read and holds no row of any kind — whatever is already synced', () => {
    expect(offersNothing(read(EMPTY))).toBe(true)
    expect(offersNothing(read({ ...EMPTY, synced: one() }))).toBe(true)
  })

  it.each([
    ['a row to write', { rows: one<Proposal['rows'][number]>() }],
    ['a row it refused', { refused: one<Proposal['refused'][number]>() }],
    ['a plan the broker closed', { closures: one<Proposal['closures'][number]>() }],
    ['a stop to fill', { stops: one<Proposal['stops'][number]>() }],
    ['a plan to link', { plan_links: one<Proposal['plan_links'][number]>() }],
  ])('is not one that holds %s', (_label, more) => {
    expect(offersNothing(read({ ...EMPTY, ...more }))).toBe(false)
  })

  it('is not one placed by an assumed clock: that notice is there to be read', () => {
    const clock_from = { broker_day: '2026-10-09', offset_minutes: 180 } as NonNullable<Proposal['clock_from']>
    expect(offersNothing(read({ ...EMPTY, clock_from }))).toBe(false)
  })

  it('is not a refusal, a question, or a terminal that was not read', () => {
    expect(offersNothing(read({ ok: false, refusal: { reason: 'binding' } } as DaySyncAnswer['proposal']))).toBe(false)
    expect(offersNothing(read(null))).toBe(false)
    expect(offersNothing({ ...read(null), reading: { state: 'absent', reason: 'terminal' } })).toBe(false)
    expect(offersNothing({ ...read(EMPTY), reading: { state: 'unreadable', detail: 'x' } })).toBe(false)
    expect(offersNothing(null)).toBe(false)
    expect(offersNothing(undefined)).toBe(false)
  })
})

it('waits ten seconds — the owner’s figure', () => {
  expect(AUTO_CLOSE_MS).toBe(10_000)
})
