/**
 * **The time a test that starts a real `node server/main.ts` is given: 20 s** — the owner's ruling A of 2026-11-11 (WATCH-1's
 * gate), for `main-startup.integration.test.ts` and `sim/sim-start.integration.test.ts` — and, since VERIFY-3b (D-958),
 * `start/lazy-start.integration.test.ts`, which spawns the same server for the same reason. Every other test keeps
 * vitest's 5 s; no assertion changed; each file's own 30 s inner guard (`startServer`'s timer) stays inside this.
 *
 * Measured, not guessed (`ARCHITECTURE.md` D-957): a start is 80–90 % module load — `main.ts`'s graph is 720 repo modules,
 * ~57,000 lines, compiled through Node's type stripping on every spawn (~1.5 CPU-s, CPU-bound). Idle: spawn → banner
 * 1.6–1.7 s warm, 3.1 s cold. Inside the integration stage (CPU ~86 % busy, all-core clock ~70 % of max): 6.9–9.3 s —
 * so the 5 s default failed every gate of 2026-11-10, on HEAD too. 20 s is about twice the worst measured. VERIFY-3b
 * (D-958) moved ~85 % of that graph after listen — idle spawn → listening ~450 ms — but a test that asks the journal
 * anything still waits for it to load, so this stays (D-957's limits, unchanged); the verify summary prints the start time.
 */
export const SPAWNED_SERVER_TEST_MS = 20_000
