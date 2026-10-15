import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

import { isTestJournal } from '../server/db/e2e-root.ts'
import { currentRun } from '../server/dev/test-ports.ts'
import { seedDefinitions, shardJournalRoot } from './seed-definitions.ts'

/**
 * **Before the first spec: check we are talking to the test journal.**
 *
 * This project has now lost four bugs to one root cause — the harness's assumption about what it
 * was talking to was never itself verified:
 *
 * - **D-039** client source swallowed by the dev proxy — blank page, 403 tests green
 * - **D-053** paste listener on a sibling — `Ctrl+V` dead, 542 tests green
 * - **D-060** e2e asserting the staged strip, not the day list — green while the upload was in flight
 * - **D-070** e2e writing to the **real journal** — every spec green, answered by the wrong server
 *
 * D-070 is the one this closes. A stale `node --watch server/main.ts` from an earlier session
 * still held the API port, pointed at the real `data/`. The test run's own API could not bind and
 * died quietly, `concurrently` kept Vite alive, and the `/api` proxy forwarded every write to the
 * old server. **71 accounts went into his actual journal** — and every spec passed the whole time,
 * because a working server was answering. It was simply the wrong one.
 *
 * Every one of the four was found by a person looking at a browser or at the data. None by the
 * suite, because the suite never asked. This asks, once, and the answer is one assertion.
 *
 * Three things about how it is written are load-bearing:
 *
 * - It runs as a **setup project** the specs depend on, not as `globalSetup`. `globalSetup`'s
 *   ordering against `webServer` is version-dependent, and this has to run against a live server.
 *   As a project dependency it runs after the server is up and before any spec, and a failure
 *   stops the whole run rather than producing one red test among many green ones.
 * - It goes through **`baseURL`**, so the request follows the Vite proxy — the same hop that was
 *   wrong in D-070. Asking the API directly on its own port would test the half that was never
 *   broken.
 * - It asserts the **resolved** path, not a configured one. `HAMRAH_DATA_ROOT` being *set*
 *   correctly is what everyone believed on day 9; where the answering process was actually
 *   writing is the fact that mattered.
 */

/**
 * **Two questions, because a sharded run makes one of them circular.**
 *
 * Each shard has a journal of its own — `data-e2e/s1`, `s2`, … — handed to its server through
 * `HAMRAH_DATA_ROOT`. The obvious update to this file was to compare the server's answer against that
 * same variable, and it would have been worthless: the variable is where the server got the value, so
 * the two agree by construction and the assertion proves only that one environment variable equals
 * itself. That is precisely the trap §7's banner is about, and D-070 is what it costs.
 *
 * So the check is split:
 *
 * - **`E2E_ROOT` is computed from this file's own location**, never from the environment, and the
 *   answering root must sit inside it. This is the half that cannot be fooled, and it is the half that
 *   matters: whatever else is wrong, the run is not writing to `data/`.
 * - **The exact root is still asserted**, so a shard answered by its neighbour's server — which would
 *   have the right *parent* and the wrong journal — fails here rather than as a mystery about a card
 *   that someone else deleted.
 */
const E2E_ROOT = fileURLToPath(new URL('../data-e2e', import.meta.url))
const EXPECTED_DATA_ROOT = currentRun().dataRoot

/** In order, and the second only if the first passed: nothing is opened until the journal is proved to be the test one. */
test.describe.configure({ mode: 'serial' })

test('the API answering this run is the test one, writing to the test journal', async ({
  request,
  baseURL,
}) => {
  // `webServer` waits for Vite only. The API starts by migrating the journal just emptied (~2 s), and a warm Vite is
  // up in ~0.3 s — so the first ask can meet a proxy with nothing behind it (BUG-2's session, 2026-10-15). Asked again
  // until an answer comes; *whose* answer it is stays the assertions' below, unchanged.
  let response = await request.get('/api/health')
  for (const waitUntil = Date.now() + 30_000; !response.ok() && Date.now() < waitUntil;) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    response = await request.get('/api/health')
  }

  expect(
    response.ok(),
    `GET ${String(baseURL)}/api/health did not answer — no server, or one that has no /api/health`,
  ).toBe(true)

  const health = (await response.json()) as {
    data_root: string
    media_root: string
    backups_root: string
    pid: number
  }

  /**
   * The uncheatable half, asserted first so that a run against `data/` says *that* rather than
   * something about shards. `E2E_ROOT` is this file's sibling folder; no environment variable can move
   * it.
   */
  /**
   * **Through `isTestJournal`, not `startsWith`** — on `data-integrity-reviewer`'s finding. A bare prefix
   * test is the thing `e2e-root.ts`' own comment warns about by name, and it stood here anyway: it would
   * have accepted a sibling `data-e2e-scratch/`. The same function that decides which folders may be
   * *deleted* now decides which may be *written*, so the two cannot drift apart.
   */
  expect(
    isTestJournal(health.data_root, E2E_ROOT),
    'THE E2E RUN IS POINTED AT A JOURNAL OUTSIDE data-e2e/.\n' +
      `  answering ${health.data_root}  (pid ${String(health.pid)})\n` +
      `  and every test journal must be ${E2E_ROOT} or one of its s1…s8 shards\n` +
      'If that is his real journal, stop this run. This is D-070.',
  ).toBe(true)

  expect(
    health.data_root,
    'THIS SHARD IS POINTED AT THE WRONG JOURNAL.\n' +
      `  expected  ${EXPECTED_DATA_ROOT}\n` +
      `  answering ${health.data_root}  (pid ${String(health.pid)})\n` +
      'Either a stale server is holding this shard’s API port, or two shards were given the same ' +
      'port. Both show up here as the wrong journal answering. ' +
      'This is D-070: the specs will all pass against the wrong database if this is not checked.',
  ).toBe(EXPECTED_DATA_ROOT)

  // Media and backups follow the data root, so if those disagree the paths module has been
  // changed in a way that would put screenshots and backups somewhere the data root does not say.
  expect(health.media_root.startsWith(EXPECTED_DATA_ROOT)).toBe(true)
  expect(health.backups_root.startsWith(EXPECTED_DATA_ROOT)).toBe(true)
})

/**
 * **Then, once: every account a spec creates takes the two pre-0027 definitions** (INSTR-1, `seed-definitions.ts`).
 *
 * Here because this is the one moment that is after the test server created and migrated the shard's journal — it
 * has just answered — and before any spec creates an account: every spec project depends on this one. Serial with
 * the test above, so the database file is never opened unless the server answering was proved to be writing to it.
 *
 * It asserts what it did through the app, not through the connection that did it: an account created over the API
 * comes back with its two definitions, and is then removed so the specs still start from an empty journal.
 */
test('every account a spec creates takes the two definitions every journal held before 0027', async ({ request }) => {
  const root = shardJournalRoot()
  expect(root, 'the journal to seed is the one the server above said it is writing to').toBe(EXPECTED_DATA_ROOT)
  seedDefinitions(root)

  const created = await request.post('/api/accounts', {
    data: { name: 'seed check', account_type: 'DEMO', broker: 'Seed', currency: 'USD', opened_on: '2026-10-01', initial_balance_minor: 100_000, risk_pct_max_bp: null, rr_min_hundredths: null },
  })
  expect(created.ok(), await created.text()).toBe(true)
  const { id } = (await created.json()) as { id: string }
  const defined = (await (await request.get(`/api/accounts/${id}/instruments`)).json()) as { symbol: string; price_scale: number }[]
  expect(defined.map((row) => `${row.symbol}@${String(row.price_scale)}`).sort()).toEqual(['US30@10', 'XAUUSD@100'])
  expect((await request.delete(`/api/accounts/${id}`)).ok()).toBe(true)
})
