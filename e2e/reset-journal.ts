import fs from 'node:fs'

import { assertPlainDirectory, e2eRootFrom } from '../server/db/e2e-root.ts'

/**
 * **Empties the e2e journal before the test server starts** — run by `playwright.config.ts`' `webServer`
 * command, ahead of `pnpm dev`, so it happens before any server has the database open, whatever order
 * Playwright's own hooks run in. Every refusal is in `server/db/e2e-root.ts`.
 *
 * A file held open — a stale server still using the test journal — makes the delete fail, and the run with
 * it. That is D-070's situation, now stopped before the first spec rather than discovered after.
 */
const root = e2eRootFrom(process.env)
assertPlainDirectory(root)
try {
  fs.rmSync(root, { recursive: true, force: true })
} catch (cause: unknown) {
  // Said the way `main.ts` says EADDRINUSE: which server, and what to do. The folder may be half emptied, which
  // is harmless — it is the test journal, and the next run empties the rest.
  console.error(`
  reset-journal: could not empty ${root}.
  Something still has it open — almost certainly a test server left running from an earlier run.
  Stop it, then run again.
`)
  throw cause
}
console.log(`reset-journal: emptied ${root}`)
