import { defineConfig } from '@playwright/test'

import { DIRECTION_STORAGE_KEY, LANGUAGE_STORAGE_KEY } from './client/app/language.ts'
import { HARNESS_PINS } from './e2e/harness-pins.ts'
import { MAX_SHARDS } from './server/db/e2e-root.ts'
import { currentRun, DEFAULT_API_PORT, simWindowPorts, testShard, WEB_ORIGIN } from './server/dev/test-ports.ts'

/**
 * **This config describes one shard, and the shard is whichever one the environment says.**
 *
 * `pnpm test:e2e` is now `server/dev/e2e-shards.ts`, which runs four of these at once — four whole
 * `playwright test --shard=i/4` processes, each with its own API port, its own Vite port and its own
 * journal. Inside a shard nothing changed: still `workers: 1`, still `fullyParallel: false`, still both
 * precondition projects, still the same two projects in the same order.
 *
 * That is deliberate, and it is the reason this was done with shards rather than by raising `workers`.
 * Every mechanism this suite relies on to know what it is talking to — `health.setup.ts` (D-076),
 * `rtl.setup.ts`, `PROJECT_SLOT` in the sync specs, `backup-picker.spec.ts`' assumption that nothing
 * else is writing while it replaces the journal — keeps working unexamined, four times over. Raising
 * `workers` would have had to replace all four, and a faster suite that re-opened D-070 would be a bad
 * trade at any speed.
 *
 * With nothing set, this is shard 1 of 1 and a bare `pnpm test:e2e:one` behaves as the whole suite
 * always did.
 */
const RUN = currentRun()
const BASE_URL = WEB_ORIGIN
const SIM_WINDOW = simWindowPorts(testShard(RUN.api - DEFAULT_API_PORT + 1, MAX_SHARDS))

/**
 * **English text in a right-to-left document** — what the `e2e-rtl` project runs every spec in (D-153).
 *
 * Once the interface is Farsi, the suite cannot run under `fa`: it selects by English text. The override
 * keeps the text English and flips only the direction, so every spec still asks its own question, now
 * in RTL — the net that found 12a's direction-blind tab test.
 */
const RTL_ENGLISH = {
  cookies: [],
  origins: [
    {
      origin: BASE_URL,
      localStorage: [
        { name: LANGUAGE_STORAGE_KEY, value: 'en' },
        { name: DIRECTION_STORAGE_KEY, value: 'rtl' },
        ...HARNESS_PINS,
      ],
    },
  ],
}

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
  // FLAKY-4 (D-1062): every expect over 5 s named after the run, by spec and line — `pnpm verify` adds it to its own list.
  reporter: [['list'], ['./server/dev/slow-waits-reporter.ts']],
  /**
   * **An `expect` waits up to 10 s, not Playwright's default 5** (FLAKY-4, his ruling of 2026-11-21, D-1062). SEC-1's gate
   * was red five times on shard 2, each time on a different 5-s wait, while HEAD's shard 2 did the same on that evening's
   * machine. The per-test timeout is unchanged (30 s), and the reporter above names every wait past 5 s, so the slowness
   * this absorbs is still seen. A spec's own `{ timeout }` is untouched.
   */
  expect: { timeout: 10_000 },
  use: {
    baseURL: BASE_URL,
    /**
     * **The test locale is pinned to English** — `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §1's corollary.
     *
     * The specs select by visible English text, and the app now defaults to Farsi. Seeding the preference
     * here keeps all of them reading the app they were written against, with no spec edited to do it.
     * Direction and, from 12b, Farsi get their own specs, which override this with `test.use`.
     */
    storageState: {
      cookies: [],
      // GREEN-2's two pins, for the same reason: the mood picker would open by itself on every spec's today (D-669), and
      // the suite's prop accounts would veil the balance and today's nets the specs read (D-667).
      origins: [{ origin: BASE_URL, localStorage: [
        { name: LANGUAGE_STORAGE_KEY, value: 'en' }, ...HARNESS_PINS,
      ] }],
    },

    /**
     * **The theme is pinned, for the same reason the language is** (13b).
     *
     * Playwright's own default is `light`, so the moment a light palette existed the whole suite quietly
     * moved into it — 152 specs written and read against dark, now exercising a theme nobody chose. That is
     * not a failure, since a theme is custom properties and no behaviour follows from it, but it is the
     * harness deciding something about the app without saying so (§7's banner). Dark is what he uses and what
     * these specs were written against. `theme.spec.ts` emulates light explicitly where that is its subject.
     */
    colorScheme: 'dark',

    /**
     * **A failure leaves its evidence** (13c).
     *
     * A 502 from the test server has now interrupted three runs — 12b, 12b-3, 13b-2 — and is still unexplained,
     * because each time the page, the network and the timing were gone by the time anyone looked. This does not
     * hunt it; it makes sure the next one is recorded. Passing tests keep nothing, so a green run costs no disk.
     *
     * **`test-results/` is emptied when the next run starts.** Copy the folder of a failure before running again.
     * Open a trace with `pnpm exec playwright show-trace test-results/<test>/trace.zip`.
     */
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  /**
   * A precondition every spec depends on.
   *
   * `e2e/health.setup.ts` asks the running server which data root it is actually writing to, and
   * refuses the run if it is not `data-e2e/`. Four bugs in this project share one root — the
   * harness's assumption about what it was talking to was never itself verified — and D-070 is
   * the one this stops: a stale server on the API port put 71 test accounts into the real journal
   * while every spec passed.
   *
   * A **project dependency** rather than `globalSetup`: it has to run against a live server, and
   * `globalSetup`'s ordering against `webServer` is version-dependent. As a dependency it runs
   * after the server is up, before any spec, and a failure stops the whole run.
   */
  /**
   * **Every file pattern is anchored at a path separator** (13c). Playwright matches these against the whole
   * absolute path, so `/direction\.spec\.ts$/` also matched `untouched-direction.spec.ts` and silently dropped
   * a spec from `e2e-rtl` (D-193). The rename fixed that one file and left the pattern as it was; the three
   * below all had the same shape. `[\\/]` is the separator on either platform.
   */
  projects: [
    { name: 'precondition', testMatch: /[\\/]health\.setup\.ts$/ },
    {
      name: 'e2e',
      testIgnore: /\.setup\.ts$/,
      dependencies: ['precondition'],
    },
    /**
     * The same specs, right-to-left (D-153). Its precondition proves the override took effect before any
     * spec runs, the way `health.setup.ts` proves which journal answers. `direction.spec.ts` sets its own
     * language with `test.use` — it asks a question about the language itself — so it runs once, in the
     * default project.
     */
    {
      name: 'precondition-rtl',
      testMatch: /[\\/]rtl\.setup\.ts$/,
      dependencies: ['precondition'],
      use: { storageState: RTL_ENGLISH },
    },
    {
      name: 'e2e-rtl',
      // sim.spec.ts and sim-one-window.spec.ts start one simulator per shard, so they run once, in the default project (SIM-1, SIM-3c);
      // raw-core.spec.ts its one raw journal (MOD-0, D-1056).
      testIgnore: [/\.setup\.ts$/, /[\\/]direction\.spec\.ts$/, /[\\/]sim\.spec\.ts$/, /[\\/]sim-one-window\.spec\.ts$/, /[\\/]raw-core\.spec\.ts$/],
      dependencies: ['precondition-rtl'],
      use: { storageState: RTL_ENGLISH },
    },
  ],
  webServer: {
    /**
     * `reset-journal.ts` empties `data-e2e/` first, then the servers start on an empty journal (13c). Before
     * this, "thrown away between runs" below was not true: the folder only grew, and runs slowed with it
     * (D-175, 13a, 13b-2). It runs in the command rather than in `globalSetup` so that it precedes the server
     * whatever Playwright's hook order is, and it refuses any folder but `data-e2e/` (`server/db/e2e-root.ts`).
     */
    /**
     * **`dev:test`, not `dev`: the API runs without `node --watch` here** (day 17, D-246).
     *
     * A file watcher in a test run is a source of nondeterminism with no benefit. Day 16 proved this one restarts
     * the API mid-run — `Restarting 'server/main.ts'` in the piped output below, four times in one run — and every
     * restart is a window in which `/api/…` is refused and whatever spec is running fails on a 502 that looks like
     * an application bug. The client keeps **Vite's** watcher: it is served from source and needs it.
     *
     * **The second time this watcher has caused harm.** On 11b, saving a `.sql` file while `pnpm dev` ran migrated
     * the real journal (D-089, and §3's standing banner). That was routed around with a warning; this removes the
     * watcher from the one place it has no purpose at all.
     */
    command: 'node e2e/reset-journal.ts && pnpm dev:test',
    url: BASE_URL,
    /**
     * Its own database and media directory, thrown away at the start of every run.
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
      // This shard's journal and this shard's API port, from `server/dev/test-ports.ts`. A guard test
      // there asserts that no shard, at any permitted shard count, can land on 8787 or on `data/`.
      HAMRAH_DATA_ROOT: RUN.dataRoot,
      PORT: String(RUN.api),
      HAMRAH_WEB_PORT: String(RUN.web),
      /**
       * **A MetaTrader connector that is never there** (day 16, D-241). Port 9 serves nothing on this machine, so every
       * spec runs against the app most people have — no connector — whether or not his own is running on 18813. The
       * results must not depend on his desk. `e2e/terminal.spec.ts` asserts that this took effect.
       */
      HAMRAH_CONNECTOR_URL: 'http://127.0.0.1:9',
      /** **No live guard in a test run** (5L-A, D-386): the one timer in the server never starts here. */
      HAMRAH_LIVE_GUARD: 'off',
      /**
       * **No plan closes by itself in a test run** (UX-11 item 14, D-1030): the loop's passes run with the guard off, and
       * a spec's back-dated plan would close within five seconds. The rule is `plan-lapse.test.ts`'s and its pass's;
       * `server/plan-lapse/lapse-off.test.ts` holds this line.
       */
      HAMRAH_PLAN_LAPSE: 'off',
      /**
       * **The plan executor's folder is this shard's own** (EXEC-1, D-707; rule 18). Without it a send in a spec would
       * write a request file into his real `%APPDATA%\MetaQuotes\…\Common\Files\HamrahJournal\exec\`, where his EA reads.
       * Under the shard's journal, so the reset empties it. `server/executor/exec-folder.test.ts` holds this line.
       */
      HAMRAH_EXEC_FOLDER: `${RUN.dataRoot}/mt5-exec`,
      /**
       * **The prep indicator's folder is this shard's own too** (PREP-1, D-939; PLAN-LINES-1, D-960): the loop runs here
       * with the guard off, and its prep pass reads — and its plans pass writes — only this folder, never his
       * `…\HamrahJournal\prep\`. `server/prep/prep-folder.test.ts` and `server/plan-lines/plan-lines-folder.test.ts` hold it.
       */
      HAMRAH_PREP_FOLDER: `${RUN.dataRoot}/mt5-prep`,
      /**
       * **The simulator this shard's window may start** (SIM-3c, `sim-one-window.spec.ts`): its own root beside the
       * shard's journal, and the page the spec's own Vite serves — never his `hamrah-sim`, which a test journal refuses
       * anyway (`supervisorRefusals`). Read under a test's journal only (`test-page.ts`).
       */
      HAMRAH_SIM_ROOT: SIM_WINDOW.root,
      HAMRAH_SIM_CLIENT: 'none',
      HAMRAH_SIM_PAGE: `http://127.0.0.1:${String(SIM_WINDOW.web)}`,
    },
    reuseExistingServer: false,
    timeout: 60_000,
    /**
     * **The API's own output is kept, because the traces ran out of things to say** (day 16).
     *
     * 13c kept traces for the unexplained 502 (`trace: 'retain-on-failure'`), and on day 16 that paid: two runs
     * failed, and both traces show the same thing — Vite answering its own requests normally while `/api/…` is
     * refused in 3–11 ms, which is a connection refused, not a slow answer. So the API was not listening, twice,
     * minutes apart, and recovered on its own each time.
     *
     * What no trace can show is what that process was doing, because its stdout was thrown away — including the
     * line `node --watch` prints when it restarts, and the startup banner with its pid. Piping both is the next
     * piece of evidence, and it costs nothing on a green run.
     */
    stdout: 'pipe',
    stderr: 'pipe',
  },
})
