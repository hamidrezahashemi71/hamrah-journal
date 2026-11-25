import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { CANCEL_TRY_CEILING } from '../schemas/executor-order.ts'
import {
  CANCEL_RETRY_AFTER_MS, CANCEL_TRIES, FINAL_REFUSALS, FINAL_RETCODES, gaveUp, isLastRefusal, journalRetryOf, retryVerdictOf, triesSaidOf, type RetryRow,
} from './cancel-retry.ts'
import { CANCEL_REFUSAL_CODES } from './protocol.ts'

/**
 * **The journal's own refused cancel, tried again** (EXEC-CANCEL-2, D-1100): the verdict table row by row (the plan's
 * §2.1), the next try at its edges, and which refusal is said. Red-proofed against this file alone: every refusal final
 * (the table's retry rows red); the spacing a millisecond early; the last try read as `CANCEL_TRIES + 1`.
 */
const AT = '2026-11-25T08:00:00.441Z'
const AT_MS = Date.parse(AT)
const row = (over: Partial<RetryRow> = {}): RetryRow => ({
  status: 'PLACED', cancel_id: 'k2f9a0b1', cancel_reason: 'PLAN_CLOSED', cancel_refusal: 'SEND_FAILED', cancel_retcode: 10_031, cancel_at: AT, cancel_try: null, ...over,
})

describe('the verdict table — every refusal is tried again but two kinds', () => {
  it.each([
    ['STALE', null, 'retry'], // the EA read it late: it is back
    ['DISABLED', null, 'final'], ['BAD_TOKEN', null, 'final'], ['WRONG_LOGIN', null, 'final'], // his hand
    ['BAD_FILE', null, 'final'], ['DUPLICATE_ID', null, 'final'], // the journal's own defect
    ...[10_031, 10_012, 10_024, 10_028, 10_004, 10_020, 10_021].map((code) => ['SEND_FAILED', code, 'retry'] as const), // passing
    ['SEND_FAILED', 10_029, 'retry'], // frozen: about to trigger
    ['SEND_FAILED', 10_013, 'retry'], ['SEND_FAILED', 10_023, 'retry'], // changed or gone between the list and the send
    ...[10_006, 10_011, 10_007, 10_018].map((code) => ['SEND_FAILED', code, 'retry'] as const), // the server's generic ones
    ...[10_027, 10_026, 10_017, 10_032, 10_035].map((code) => ['SEND_FAILED', code, 'final'] as const), // only he or the broker
    ['SEND_FAILED', 10_099, 'retry'], ['SEND_FAILED', null, 'retry'], // not known: harmless and bounded
  ] as const)('%s %s → %s', (code, retcode, verdict) => {
    expect(retryVerdictOf(code, retcode)).toBe(verdict)
  })

  it('names every final code once, and none of them is STALE or SEND_FAILED', () => {
    expect(FINAL_REFUSALS.filter((code) => CANCEL_REFUSAL_CODES.includes(code))).toEqual([...FINAL_REFUSALS])
    expect(FINAL_REFUSALS).not.toContain('STALE')
    expect(new Set(FINAL_RETCODES).size).toBe(FINAL_RETCODES.length)
  })
})

describe('the next try, at its edges', () => {
  it('try 1 refused 10031: waiting until +15 s, due at it — try 2', () => {
    expect(journalRetryOf(row(), AT_MS + 15_000 - 1)).toEqual({ step: 'waiting', tryNo: 2, dueAtMs: AT_MS + 15_000 })
    expect(journalRetryOf(row(), AT_MS + 15_000)).toEqual({ step: 'due', tryNo: 2, afterMs: 15_000 })
  })

  it('try 2 at its own moment + 30 s, try 3 at + 60 s; try 4 refused → exhausted', () => {
    expect(journalRetryOf(row({ cancel_try: 2 }), AT_MS + 30_000 - 1).step).toBe('waiting')
    expect(journalRetryOf(row({ cancel_try: 2 }), AT_MS + 30_000)).toEqual({ step: 'due', tryNo: 3, afterMs: 30_000 })
    expect(journalRetryOf(row({ cancel_try: 3 }), AT_MS + 60_000 - 1).step).toBe('waiting')
    expect(journalRetryOf(row({ cancel_try: 3 }), AT_MS + 60_000)).toEqual({ step: 'due', tryNo: 4, afterMs: 60_000 })
    expect(journalRetryOf(row({ cancel_try: 4 }), AT_MS + 3_600_000)).toEqual({ step: 'exhausted' })
  })

  it('a final code; his own; unanswered at any age; not placed — no try', () => {
    expect(journalRetryOf(row({ cancel_retcode: 10_027 }), AT_MS + 60_000)).toEqual({ step: 'final' })
    expect(journalRetryOf(row({ cancel_refusal: 'DISABLED', cancel_retcode: null }), AT_MS + 60_000)).toEqual({ step: 'final' })
    expect(journalRetryOf(row({ cancel_reason: 'OWNER' }), AT_MS + 60_000)).toEqual({ step: 'his' })
    expect(journalRetryOf(row({ cancel_refusal: null, cancel_retcode: null }), AT_MS + 86_400_000)).toEqual({ step: 'open' })
    for (const status of ['SENT', 'FILLED', 'REMOVED', 'EXPIRED'] as const) expect(journalRetryOf(row({ status }), AT_MS + 60_000)).toEqual({ step: 'none' })
    expect(journalRetryOf(row({ cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_at: null }), AT_MS)).toEqual({ step: 'none' })
  })

  it('STALE — the EA back after an hour — is due at once; a refused cancel with no moment (before 0073) is not tried', () => {
    expect(journalRetryOf(row({ cancel_refusal: 'STALE', cancel_retcode: null }), AT_MS + 3_600_000)).toEqual({ step: 'due', tryNo: 2, afterMs: 15_000 })
    expect(journalRetryOf(row({ cancel_at: null }), AT_MS + 3_600_000)).toEqual({ step: 'final' })
  })

  it('judges the row’s kept code: a SEND_FAILED that kept none is tried again', () => {
    expect(journalRetryOf(row({ cancel_retcode: null }), AT_MS + 15_000).step).toBe('due')
  })
})

describe('which written refusal is said', () => {
  it('his, always; a final code; the last try — and never a refusal with a try to come', () => {
    expect(isLastRefusal(row({ cancel_reason: 'OWNER' }))).toBe(true)
    expect(isLastRefusal(row({ cancel_reason: 'OWNER', cancel_retcode: 10_031, cancel_try: null }))).toBe(true)
    expect(isLastRefusal(row({ cancel_retcode: 10_027 }))).toBe(true)
    expect(isLastRefusal(row({ cancel_try: 4 }))).toBe(true)
    expect(isLastRefusal(row({ cancel_try: 3 }))).toBe(false)
    expect(isLastRefusal(row())).toBe(false)
    expect(isLastRefusal(row({ cancel_refusal: null, cancel_retcode: null }))).toBe(false) // nothing refused, nothing said
  })

  it('the journal gave up only at its last try with a code worth another — never for his, never for a final code', () => {
    expect(gaveUp(row({ cancel_try: 4 }))).toBe(true)
    expect(gaveUp(row({ cancel_try: 4, cancel_retcode: 10_027 }))).toBe(false)
    expect(gaveUp(row({ cancel_reason: 'OWNER' }))).toBe(false)
    expect(gaveUp(row({ cancel_try: 3 }))).toBe(false)
  })

  it('the sentence names CANCEL_TRIES only when the journal gave up — else today’s', () => {
    expect(triesSaidOf(row({ cancel_try: 4 }))).toBe(CANCEL_TRIES)
    for (const over of [{ cancel_try: 3 }, { cancel_try: 4, cancel_retcode: 10_027 }, { cancel_reason: 'OWNER' as const }]) expect(triesSaidOf(row(over))).toBeNull()
  })
})

describe('the budget’s guards', () => {
  it('one wait after each try but the last; CANCEL_TRIES is the schema’s ceiling and migration 0085’s', () => {
    expect(CANCEL_RETRY_AFTER_MS).toHaveLength(CANCEL_TRIES - 1)
    expect(CANCEL_TRIES).toBe(CANCEL_TRY_CEILING)
    const ddl = fs.readFileSync(fileURLToPath(new URL('../../server/db/migrations/0085_exec_cancel2.sql', import.meta.url)), 'utf8')
    expect(ddl).toContain(`cancel_try BETWEEN 2 AND ${String(CANCEL_TRIES)}`)
  })

  it('is the owner’s Q1 = A: four tries at about +15, +45 and +105 s', () => {
    expect(CANCEL_TRIES).toBe(4)
    expect(CANCEL_RETRY_AFTER_MS.reduce((sum, ms, at) => [...sum, (sum[at - 1] ?? 0) + ms], [] as number[])).toEqual([15_000, 45_000, 105_000])
  })
})
