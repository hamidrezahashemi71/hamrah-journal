import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ackFileOf, ORDER_TYPES, REFUSAL_CODES, requestFileOf } from './protocol.ts'
import { parseAck, parseRequest } from './protocol-read.ts'
import { ROOT } from '../source-files.ts'

/**
 * **What `ExecutorSelfTest.mq5` wrote on his demo, read by the journal's own readers** (EXEC-2 item 3). No session can
 * run MQL5 (D-314); the owner runs the script on an XAUUSD chart and copies
 * `Common\Files\HamrahJournal\exec\selftest\` to `executor/tests/selftest-output/`. Until he does, this is skipped.
 *
 * It proves the two sides agree in both directions: every answer the EA's writer made passes `parseAck` with the
 * status and code the case expected, and every request the EA's reader accepted passes `parseRequest` — while the two
 * it refused (no `end=1`, a missing key) are absent to the journal too.
 *
 * **From 1.02 on (UX-10C, D-1017)** the output also holds: a PLACE with his price cancel (15 keys) accepted by both, one
 * of its keys alone and an unknown side refused by both (BAD_FILE), a `REMOVED` `cause=PRICE` answer as the EA writes it
 * (`REMOVED:PRICE`), and `ExecPriceReached`'s own cases (`TRUE` / `FALSE`, id `-`, no file). An output from an EA before
 * 1.02 has none of them, and still passes. The committed output is 1.02's, whole: its 36 cases (UX-10B item 00).
 */
const PURE = new Set(['TRUE', 'FALSE'])
const PRICE_EA = [1, 2] as const
const CASES_FROM_1_02 = 36

const OUTPUT = join(ROOT, 'executor', 'tests', 'selftest-output')
const RESULT = join(OUTPUT, 'selftest-result.txt')
const present = existsSync(RESULT)

interface Case {
  readonly name: string
  readonly id: string
  readonly expected: string
  readonly got: string
  readonly result: string
}

function readResult(): { login: number; version: readonly [number, number]; cases: Case[]; end: string } {
  const lines = readFileSync(RESULT, 'utf8').split('\n').filter((line) => line !== '')
  const header = /^#hamrah-executor-selftest v1,([1-9]\d*),[^,]+,(\d{1,3})\.(\d{1,3}),/.exec(lines[0] ?? '')
  const cases = lines.slice(1, -1).map((line) => {
    const [tag, name = '', id = '', expected = '', got = '', result = ''] = line.split(',')
    expect(tag).toBe('v1')
    return { name, id, expected, got, result }
  })
  return { login: Number(header?.[1] ?? 0), version: [Number(header?.[2] ?? 0), Number(header?.[3] ?? 0)], cases, end: lines.at(-1) ?? '' }
}

/** The EA's version as two integers (M3) — at or after the one that watches a price. */
const watchesPrice = ([major, minor]: readonly [number, number]): boolean => major > PRICE_EA[0] || (major === PRICE_EA[0] && minor >= PRICE_EA[1])
/** A case that wrote files: a request, and an answer unless the file was not one yet. */
const withFiles = (one: Case): boolean => !PURE.has(one.expected)

describe.skipIf(!present)('the EA’s self-test output, as the journal reads it', () => {
  it('is whole, and every case passed on his terminal', () => {
    const { login, version, cases, end } = readResult()
    expect(login).toBeGreaterThan(0)
    if (watchesPrice(version)) expect(cases).toHaveLength(CASES_FROM_1_02)
    expect(end).toBe(`#end,${String(cases.length)},0`)
    expect(cases.filter((one) => one.result !== 'PASS')).toEqual([])
  })

  it('covers every refusal code a fixture can cause, and every order type — and from 1.02, the price cancel’s cases', () => {
    const { version, cases } = readResult()
    const expected = new Set(cases.map((one) => one.expected))
    const wanted = [
      ...REFUSAL_CODES.filter((code) => code !== 'SEND_FAILED'),
      ...ORDER_TYPES.map((type) => `WOULD_PLACE:${type}`),
      'ABSENT',
      ...(watchesPrice(version) ? ['REMOVED:PRICE', 'TRUE', 'FALSE'] : []),
    ]
    expect(wanted.filter((code) => !expected.has(code))).toEqual([])
  })

  it('answers exactly as the contract reads them', () => {
    const { login, cases } = readResult()
    for (const one of cases.filter((each) => each.expected !== 'ABSENT' && withFiles(each))) {
      const ack = parseAck(readFileSync(join(OUTPUT, ackFileOf(login, one.id, 1)), 'utf8'))
      expect(ack, one.name).not.toBeNull()
      if (one.expected.startsWith('WOULD_PLACE:')) {
        expect({ status: ack?.status, type: ack?.type }, one.name).toEqual({ status: 'WOULD_PLACE', type: one.expected.slice('WOULD_PLACE:'.length) })
      } else if (one.expected === 'REMOVED:PRICE') {
        expect({ status: ack?.status, cause: ack?.cause }, one.name).toEqual({ status: 'REMOVED', cause: 'PRICE' })
      } else {
        expect({ status: ack?.status, reason: ack?.reason }, one.name).toEqual({ status: 'REFUSED', reason: one.expected })
      }
    }
  })

  it('reads every request as the EA read it — accepted by both, or absent to both', () => {
    const { login, version, cases } = readResult()
    const priced: string[] = []
    for (const one of cases.filter(withFiles)) {
      const request = parseRequest(readFileSync(join(OUTPUT, requestFileOf(login, one.id)), 'utf8'))
      if (one.expected === 'ABSENT' || one.expected === 'BAD_FILE') expect(request, one.name).toBeNull()
      else expect(request?.id, one.name).toBe(one.id)
      if (request?.op === 'PLACE' && request.cancel !== null) priced.push(one.name)
    }
    // From 1.02: the 15-key PLACE the EA accepted is accepted here too, with its level and side.
    if (watchesPrice(version)) expect(priced.length, 'no accepted request with a price cancel').toBeGreaterThan(0)
  })

  it('a pure case wrote no file — its id is "-"', () => {
    for (const one of readResult().cases.filter((each) => !withFiles(each))) expect(one.id, one.name).toBe('-')
  })
})

it.skipIf(present)('waits for the owner’s self-test output (executor/tests/selftest-output/, see executor/README.md)', () => {
  expect(existsSync(OUTPUT)).toBe(false)
})
