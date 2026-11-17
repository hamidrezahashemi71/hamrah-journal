import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT } from '../../shared/source-files.ts'
import { replayPython } from './replay-process.ts'

/**
 * **The simulator answers a request as his EA does, byte for byte** (SIM-2, SIM-R4, D-744): every request of the EA's
 * own self-test (`executor/tests/selftest-output/`, run on his demo 2026-10-23) put through `ea_rules.py` under the
 * case's own config and state — as `ExecutorSelfTest.mq5` sets them, one change per case — gives the EA's own answer
 * file, every byte of it. WOULD_PLACE is the EA's DRY_RUN answer; the simulator never sends one, but its order fields
 * are exactly PLACED's, so this is where the port of `ExecAckOrder` is held.
 *
 * The self-test's terminal at 14:59:58: XAUUSD Bid 4024.49 / Ask 4024.58 (its BUY_LIMIT is Ask less 300 points, its
 * SELL_LIMIT Bid plus 300), stops level 0, one lot step of 0.01, its account's equity well above 5 % of 2.00 USD.
 */
const SELFTEST = join(ROOT, 'executor', 'tests', 'selftest-output')

/** `Fresh()`'s config and state, then the one change each case makes (ExecutorSelfTest.mq5). */
const CASES: Record<string, Record<string, unknown>> = {
  selft006: { already_processed: true },
  selft014: { max_lots_hundredths: 1 },
  selft015: { max_risk_bp: 0 },
  selft016: { own_pendings: 2 },
  selft018: { enabled: false },
  selft019: { killed: true },
}

const HARNESS = String.raw`
import json, sys
sys.path[:0] = [sys.argv[1]]
from hamrah_sim_replay.ea_files import Ack, format_ack, order_ack
from hamrah_sim_replay.ea_rules import ABSENT, BAD, Config, State, Symbol, broker_seconds, check_place, parse_request
folder, cases = sys.argv[2], json.loads(sys.argv[3])
now = broker_seconds("2026-10-23T14:59:58")
symbol = Symbol(name="XAUUSD", digits=2, value_per_unit_minor=10000, lot_step=1, min_lot=1, max_lot=10000)
answers = {}
for n in range(1, 24):
    request_id = "selft%03d" % n
    with open(f"{folder}/req-53196379-{request_id}.txt", encoding="ascii", newline="") as file:
        text = file.read()
    change = cases.get(request_id, {})
    read = parse_request(text)
    if read == ABSENT:
        answers[request_id] = None
        continue
    if read == BAD or read.id != request_id:
        answers[request_id] = format_ack(Ack(id=request_id, status="REFUSED", at_broker=now, reason="BAD_FILE"))
        continue
    cfg = Config(token="selftest-token-0123456789", login=53196379, enabled=change.get("enabled", True),
                 max_lots_hundredths=change.get("max_lots_hundredths", 100), max_risk_bp=change.get("max_risk_bp", 500), max_pendings=2)
    st = State(now=now, age_seconds=now - broker_seconds(read.created_broker), own_pendings=change.get("own_pendings", 0),
               killed=change.get("killed", False), already_processed=change.get("already_processed", False),
               bid=402449, ask=402458, equity_minor=1_000_000)
    code, order = check_place(read, cfg, st, symbol)
    answers[request_id] = (format_ack(order_ack(request_id, "WOULD_PLACE", now, order, 2, 0)) if code == ""
                           else format_ack(Ack(id=request_id, status="REFUSED", at_broker=now, reason=code)))
print(json.dumps(answers))
`

function portAnswers(): Record<string, string | null> {
  const run = spawnSync(replayPython(), ['-I', '-c', HARNESS, join(ROOT, 'sim', 'replay'), SELFTEST, JSON.stringify(CASES)], { encoding: 'utf8', windowsHide: true })
  expect(run.stderr).toBe('')
  return JSON.parse(run.stdout) as Record<string, string | null>
}

describe('ea_rules.py against the EA’s own self-test output', () => {
  const answers = portAnswers()
  // The 23 cases ported to the simulator's double, which stays the EA 1.01's (`ea_rules.py`'s VERSION): 1.02's price-cancel
  // cases, from selft024 on, are not ported — the simulator is never offered a price cancel (UX-10C, scope-warden).
  const ported = new Set(Array.from({ length: 23 }, (_unused, n) => `selft${String(n + 1).padStart(3, '0')}`))
  const acks = new Map<string, string>(readdirSync(SELFTEST).filter((name) => name.startsWith('ack-')).map((name): [string, string] => [name.split('-')[2] ?? '', name]).filter(([id]) => ported.has(id)))

  it('answers all 23 requests, and only the incomplete one with nothing', () => {
    expect(Object.keys(answers)).toHaveLength(23)
    expect(Object.entries(answers).filter(([, text]) => text === null).map(([id]) => id)).toEqual(['selft002'])
    expect(acks.size).toBe(22)
  })

  it.each([...Array.from({ length: 23 }, (_unused, n) => `selft${String(n + 1).padStart(3, '0')}`).filter((id) => id !== 'selft002')])(
    '%s: the same answer file as the EA’s, byte for byte',
    (id) => {
      const name = acks.get(id)
      expect(name, `no ack of ${id} in the self-test output`).toBeDefined()
      expect(answers[id]).toBe(readFileSync(join(SELFTEST, name ?? ''), 'ascii'))
    },
  )
})
