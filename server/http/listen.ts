import net from 'node:net'

/**
 * **The journal server's port, in one place** (D-195: daily use shares development's port, by the
 * owner's ruling).
 *
 * It was the literal `8787` in `main.ts`, `vite.config.ts`, `install-startup.ps1` and
 * `server/dev/test-ports.ts`. Three of those now read it from here — the PowerShell script keeps its own,
 * being a different language — because the number means something: it is the port a test run must never
 * take, and the port `pnpm db:migrate` refuses to run beside.
 */
export const JOURNAL_SERVER_PORT = 8787

/**
 * **Take the port before touching the journal.**
 *
 * `main.ts` used to migrate at line 54 and bind at line 101. Read in that order, any
 * `node server/main.ts` pointed at `data/` while something else held the port would **migrate the real
 * journal and then exit 1** — the schema changed, the server refusing to run, and the only trace a
 * message about a port. That is the mechanism the 2026-10-07 incident was described as (D-290), and
 * while the description of *what* restarted the server was wrong, this ordering was a real way to get
 * the same outcome.
 *
 * So the port is claimed first, and this is checked before `openDb` is even called.
 *
 * ## What this is not
 *
 * It is **not** a replacement for `server.on('error')` in `main.ts`, and it does not pretend to be.
 * Between this probe closing its socket and `serve()` opening one there is an instant in which another
 * process could take the port, so the EADDRINUSE handler stays as the backstop.
 *
 * What the probe buys is the *ordering*, and the argument is worth stating because it is what makes
 * the remaining race harmless: if the probe passes and the race then fires, the only database that can
 * have been migrated in between is one that `migrate-policy.ts` classified as **create** — an empty
 * file with nothing to lose. An existing journal is refused by that policy whatever this probe says.
 * The two together are what close the hole; neither does it alone.
 */
export class PortTaken extends Error {
  /**
   * Assigned in the body, **not** as a parameter property.
   *
   * `node server/main.ts` runs this file in Node's strip-only TypeScript mode, which refuses
   * `constructor(readonly port: number)` with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`. `tsc --noEmit` is
   * happy with it and so is Vitest, which transforms rather than strips — so the first thing that
   * would have noticed was the owner starting his journal. `main-startup.integration.test.ts` spawns a
   * real `node server/main.ts`, which is how this was caught instead.
   */
  readonly port: number

  constructor(port: number) {
    super(portTakenMessage(port))
    this.port = port
  }
}

/**
 * Resolves if the port can be bound on `host`, throws `PortTaken` if it is held.
 *
 * `exclusive: true` so this cannot succeed by sharing a port with a process in the same cluster — the
 * question being asked is "is anyone there", and a shared bind answers it wrongly.
 */
export async function assertPortFree(port: number, host = '127.0.0.1'): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const probe = net.createServer()

    probe.once('error', (cause: NodeJS.ErrnoException) => {
      reject(cause.code === 'EADDRINUSE' || cause.code === 'EACCES' ? new PortTaken(port) : cause)
    })

    probe.listen({ port, host, exclusive: true }, () => {
      probe.close(() => {
        resolve()
      })
    })
  })
}

/**
 * **The message, rewritten.** What stood here before said:
 *
 * > *"almost certainly the journal server started at logon (stop it with:
 * > `powershell -File scripts/install-startup.ps1 -Stop`)"*
 *
 * Following that advice is what killed the journal server **and the connector** twice on 2026-10-07
 * — `-Stop` acts on both targets — and the `-Start` that followed is what applied 0012 to the real
 * journal (D-291, and D-290's correction). The remedy was the incident.
 *
 * It is replaced by the true statement: nothing in the test suite needs this port, so a clash here is
 * never something a test run has to resolve. `server/dev/test-ports.ts` owns the ports a run may use,
 * and a guard test asserts none of them can ever be this one.
 */
function portTakenMessage(port: number): string {
  return `
  Port ${String(port)} is already in use, so this server did NOT start — and nothing was migrated.

  Something else is answering there. On this machine that is almost certainly the journal server
  started at logon, serving the real journal from data/. **Leave it running.**

  Nothing in the test suite needs this port: 'pnpm verify' binds its own (server/dev/test-ports.ts),
  and 'pnpm verify' is safe to run while the journal server is up.

  If you meant to run a second server, give it a port of its own:

    PORT=8788 pnpm dev

  Checked before the database was opened, so whatever journal this was pointed at is untouched.
`
}
