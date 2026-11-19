import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { listAllExecutorOrders } from '../repository/executor-orders.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { createExecutorTokenStore } from '../executor/token-store.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { composeJournal } from './journal.ts'
import { createShell } from './shell.ts'

/**
 * **A request that depends on a gate, racing the loop's arming, waits for it — never passes ungated** (VERIFY-3b, the
 * owner's ruling of 2026-11-11, D-958). His journal listens before its loop is armed; in that window a plan's send, the
 * sizing's day context and the alerts are held by the shell and answered only by the composed journal, whose loop
 * `mountLiveGuard` has armed. The real composition, on a temp journal, behind the real shell; the order is driven by
 * promises this test resolves itself — compose, then `ready` — and a `startLoop` that records the arming instead of
 * starting a timer. No sleep anywhere.
 */
const LOGIN = 96_440
const TOKEN = 'h4mr4h-t0ken-0123456789'

let temp: TempDb
let accountId: string
let planId: string
let execFolder: string

beforeEach(() => {
  temp = makeTempDb()
  execFolder = path.join(temp.dataRoot, 'exec')
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: null })).id
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, INSTANT)
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write(TOKEN)
  planId = createCard(temp.db, makeCard(accountId, {
    kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000,
    target_price_scaled: 417_000, volume_lots_hundredths: 5, day: localDay(), occurred_at: nowIsoWithOffset(),
  }), BY_OWNER).id
})
afterEach(() => {
  temp.cleanup()
})

/** Whether a promise has settled once everything already queued has run — a held request has not. */
async function settled(promise: Promise<unknown>): Promise<boolean> {
  let done = false
  void promise.then(() => { done = true }, () => { done = true })
  await new Promise((resolve) => { setImmediate(resolve) })
  return done
}

const request = (where: string, init?: RequestInit): Request => new Request(`http://127.0.0.1:8799${where}`, init)

/**
 * Fire `where` before the journal exists, then compose it (the loop arms), then hand it over. Answers the response and
 * the order things happened in — armed, handed over, answered — with the shell to ask again.
 */
async function race(where: string, init?: RequestInit) {
  const events: string[] = []
  const root = temp.dataRoot
  const shell = createShell({ health: { dataRoot: root, mediaRoot: temp.mediaRoot, backupsRoot: temp.backupsRoot, identity: { root: null, commit: null, build: null }, instance: 'WORK' }, clientRoot: null })
  const held = Promise.resolve(shell.fetch(request(where, init))).then((response) => { events.push('answered'); return response })
  const heldBeforeCompose = !(await settled(held))
  const armed = await composeJournal({
    db: temp.db, instance: 'WORK', identity: { root: null, commit: null, build: null }, connectorUrl: 'http://127.0.0.1:9', clientRoot: null, clientUrl: 'http://127.0.0.1:5173',
    env: { HAMRAH_DATA_ROOT: root, HAMRAH_LIVE_GUARD: 'on', APPDATA: path.join(root, 'appdata'), HAMRAH_EXEC_FOLDER: execFolder, HAMRAH_PREP_FOLDER: path.join(root, 'prep'), HAMRAH_SIM_ROOT: path.join(root, 'sim') },
    paths: { dataRoot: root, mediaRoot: temp.mediaRoot, backupsRoot: temp.backupsRoot, secretsRoot: path.join(root, 'secrets'), exportRoot: path.join(root, 'exports'), dbFile: temp.dbFile },
    startLoop: () => { events.push('armed') },
  })
  const heldWhileComposed = !(await settled(held))
  events.push('handed over') // the journal reaches the shell here, and only a request it holds can be answered after
  shell.ready(armed)
  const response = await held
  return { response, events, heldBeforeCompose, heldWhileComposed, again: () => shell.fetch(request(where, init)) }
}

const requestFiles = (): string[] => (fs.existsSync(execFolder) ? fs.readdirSync(execFolder).filter((name) => name.startsWith('req-')) : [])

describe('a gated request racing the loop’s arming', () => {
  it('a plan’s send is held until the loop is armed, refused by its gates, and writes nothing', async () => {
    // No condition of his (UX-10C): today's rule, no price — the body the dialog sends when he changes nothing.
    const send = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' } as const
    const raced = await race(`/api/executor/plans/${planId}/send`, send)
    expect(raced.heldBeforeCompose, 'answered before the journal existed').toBe(true)
    expect(raced.heldWhileComposed, 'answered before the shell was handed the journal').toBe(true)
    expect(raced.events).toEqual(['armed', 'handed over', 'answered'])

    expect(raced.response.status).toBe(409)
    const body = (await raced.response.json()) as { refused: string; verdict: { sendable: boolean; rows: { gate: string; pass: boolean; reason: { key: string } }[] } }
    expect(body.refused).toBe('gates')
    expect(body.verdict.sendable).toBe(false)
    // The guard has not judged yet — its first tick is 5 s after arming — and the gate says so rather than passing.
    expect(body.verdict.rows.find((row) => row.gate === 'S8')).toMatchObject({ pass: false, reason: { key: 'guard-stale' } })
    expect(requestFiles(), 'a request file for MetaTrader').toEqual([])
    expect(listAllExecutorOrders(temp.db), 'a ledger row').toEqual([])

    // And the same send once the journal is in place answers exactly the same.
    const again = await raced.again()
    expect({ status: again.status, body: await again.json() }).toEqual({ status: 409, body })
  })

  it('the sizing’s day context is held until the loop is armed, then answered as after', async () => {
    const raced = await race(`/api/day-context/accounts/${accountId}/today`)
    expect([raced.heldBeforeCompose, raced.heldWhileComposed]).toEqual([true, true])
    expect(raced.events).toEqual(['armed', 'handed over', 'answered'])
    const again = await raced.again()
    expect({ status: raced.response.status, body: await raced.response.text() }).toEqual({ status: again.status, body: await again.text() })
    expect(raced.response.status).toBe(200)
  })

  it('the alerts and the guard’s status are held until the loop is armed, then answered as after', async () => {
    const raced = await race(`/api/live/accounts/${accountId}/alerts?day=${localDay()}`)
    expect([raced.heldBeforeCompose, raced.heldWhileComposed]).toEqual([true, true])
    expect(raced.events).toEqual(['armed', 'handed over', 'answered'])
    const again = await raced.again()
    expect({ status: raced.response.status, body: await raced.response.text() }).toEqual({ status: again.status, body: await again.text() })
    expect(raced.response.status).toBe(200)
  })
})
