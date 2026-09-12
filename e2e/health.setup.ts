import { fileURLToPath } from 'node:url'

import { expect, test } from '@playwright/test'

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

const EXPECTED_DATA_ROOT = fileURLToPath(new URL('../data-e2e', import.meta.url))

test('the API answering this run is the test one, writing to the test journal', async ({
  request,
  baseURL,
}) => {
  const response = await request.get('/api/health')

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

  expect(
    health.data_root,
    'THE E2E RUN IS POINTED AT THE WRONG JOURNAL.\n' +
      `  expected  ${EXPECTED_DATA_ROOT}\n` +
      `  answering ${health.data_root}  (pid ${String(health.pid)})\n` +
      'Almost certainly a stale `pnpm dev` holding the API port. Stop it and run again. ' +
      'This is D-070: the specs will all pass against the wrong database if this is not checked.',
  ).toBe(EXPECTED_DATA_ROOT)

  // Media and backups follow the data root, so if those disagree the paths module has been
  // changed in a way that would put screenshots and backups somewhere the data root does not say.
  expect(health.media_root.startsWith(EXPECTED_DATA_ROOT)).toBe(true)
  expect(health.backups_root.startsWith(EXPECTED_DATA_ROOT)).toBe(true)
})
