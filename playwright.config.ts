import { fileURLToPath } from 'node:url'

import { defineConfig } from '@playwright/test'

/**
 * The tripwire, not the test suite.
 *
 * Day 10 owns the four real flows in SPEC.md §6. Today this exists for one reason: a bug that
 * blanked the entire app got through typecheck, lint, 400+ tests and a clean production build,
 * because none of those loads the app in a browser. Three more UI days run through that blind
 * spot before day 10.
 *
 * `webServer` starts the real thing — the API and Vite together, exactly as `pnpm dev` does —
 * so the module graph being served is the one a person actually loads.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://127.0.0.1:5173',
    /**
     * Its own database and media directory, thrown away between runs.
     *
     * Day 8's specs write — an account, a card, a pasted image — where the day-7 smoke test only
     * read. Against the default path that means every `pnpm test:smoke` leaves junk accounts in
     * the real journal, which it did six times before this existed.
     *
     * **`reuseExistingServer` is off for the same reason**: a `pnpm dev` already running on 5173
     * is pointed at the real `data/`, and reusing it would quietly put the tests back there.
     */
    /**
     * Its own database **and its own API port**.
     *
     * The data root alone was not enough, and day 9 found out how. `reuseExistingServer: false`
     * checks the `url` above — Vite, on 5173 — and `strictPort` makes a clash there loud. But the
     * API is a second process on a second port, and nothing was watching it. A stale
     * `node --watch server/main.ts` left over from an earlier `pnpm dev` still held 8787, pointed
     * at the real `data/`; the new API could not bind, Vite's proxy forwarded to the old one, and
     * **every e2e write went into the real journal**. Seventy-one junk accounts before it was
     * noticed — and the specs all passed throughout, because a working server answered them.
     *
     * A port of its own removes the meeting point. `server/main.ts` now also exits loudly on
     * `EADDRINUSE` rather than letting a stranger answer in its place, which is the general fix;
     * this is the specific one.
     */
    env: {
      HAMRAH_DATA_ROOT: fileURLToPath(new URL('./data-e2e', import.meta.url)),
      PORT: '8799',
    },
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
