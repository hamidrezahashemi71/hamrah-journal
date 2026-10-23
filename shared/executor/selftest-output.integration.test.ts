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
 */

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

function readResult(): { login: number; cases: Case[]; end: string } {
  const lines = readFileSync(RESULT, 'utf8').split('\n').filter((line) => line !== '')
  const header = /^#hamrah-executor-selftest v1,([1-9]\d*),/.exec(lines[0] ?? '')
  const cases = lines.slice(1, -1).map((line) => {
    const [tag, name = '', id = '', expected = '', got = '', result = ''] = line.split(',')
    expect(tag).toBe('v1')
    return { name, id, expected, got, result }
  })
  return { login: Number(header?.[1] ?? 0), cases, end: lines.at(-1) ?? '' }
}

describe.skipIf(!present)('the EA’s self-test output, as the journal reads it', () => {
  it('is whole, and every case passed on his terminal', () => {
    const { login, cases, end } = readResult()
    expect(login).toBeGreaterThan(0)
    expect(end).toBe(`#end,${String(cases.length)},0`)
    expect(cases.filter((one) => one.result !== 'PASS')).toEqual([])
  })

  it('covers every refusal code a fixture can cause, and every order type', () => {
    const expected = new Set(readResult().cases.map((one) => one.expected))
    const wanted = [
      ...REFUSAL_CODES.filter((code) => code !== 'SEND_FAILED'),
      ...ORDER_TYPES.map((type) => `WOULD_PLACE:${type}`),
      'ABSENT',
    ]
    expect(wanted.filter((code) => !expected.has(code))).toEqual([])
  })

  it('answers exactly as the contract reads them', () => {
    const { login, cases } = readResult()
    for (const one of cases.filter((each) => each.expected !== 'ABSENT')) {
      const ack = parseAck(readFileSync(join(OUTPUT, ackFileOf(login, one.id, 1)), 'utf8'))
      expect(ack, one.name).not.toBeNull()
      if (one.expected.startsWith('WOULD_PLACE:')) {
        expect({ status: ack?.status, type: ack?.type }, one.name).toEqual({ status: 'WOULD_PLACE', type: one.expected.slice('WOULD_PLACE:'.length) })
      } else {
        expect({ status: ack?.status, reason: ack?.reason }, one.name).toEqual({ status: 'REFUSED', reason: one.expected })
      }
    }
  })

  it('reads every request as the EA read it — accepted by both, or absent to both', () => {
    const { login, cases } = readResult()
    for (const one of cases) {
      const request = parseRequest(readFileSync(join(OUTPUT, requestFileOf(login, one.id)), 'utf8'))
      if (one.expected === 'ABSENT' || one.expected === 'BAD_FILE') expect(request, one.name).toBeNull()
      else expect(request?.id, one.name).toBe(one.id)
    }
  })
})

it.skipIf(present)('waits for the owner’s self-test output (executor/tests/selftest-output/, see executor/README.md)', () => {
  expect(existsSync(OUTPUT)).toBe(false)
})
