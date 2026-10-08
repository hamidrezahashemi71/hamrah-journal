import { createTerminalSource, type TerminalSource } from '../terminal/connector.ts'

/**
 * **A connector source for a test, with deadlines a loaded machine cannot decide** (day 21).
 *
 * ## Why this exists, and what it is not
 *
 * `createTerminalSource`'s real bounds — 1500 ms for a snapshot, 5000 ms for a deals read — are
 * *product* decisions: they are what makes "MetaTrader isn't running" an answer rather than a spinner
 * when the connector really is absent. They are the right numbers against a real connector over
 * loopback, and they are the wrong numbers for a test, because a test's connector is an in-process
 * HTTP server sharing a machine with whatever else the suite is doing.
 *
 * **This was not a hypothesis.** `terminal-confirm-fill.integration.test.ts`'s
 * *"refuses a profit the row does not predict"* failed once in a full `pnpm verify`, immediately after a
 * ten-minute Playwright run, with `TypeError: Cannot read properties of undefined (reading 'refusals')`.
 * It passed five times alone and three times across the whole integration project afterwards. The
 * mechanism was then reproduced deliberately rather than assumed: a connector that answers in 3000 ms
 * read with a 1500 ms bound returns `{ state: 'absent', reason: 'connector' }`, which sends the confirm
 * route down its *first* 409 — the one about the terminal — whose body carries `reading` and no
 * `comparison`. So the test read `.refusals` off `undefined` and reported a type error about its own
 * expectation, with nothing anywhere saying that the fake connector had simply been too slow.
 *
 * That is §7's banner in its original form: **a harness's assumption about what it is talking to must
 * itself be asserted.** The deadline is the assumption. This removes it from the set of things that can
 * decide a test about arithmetic, and the `expect(body.error).toContain('does not prove')` line added
 * beside that test is the other half — it names which 409 fired. **Proven by forcing it:** with this
 * bound set to 1 ms the test now fails `expected 'the terminal cannot confirm whose fill this is' to
 * contain 'does not prove'`, printing the server's own sentence, where before it failed with a type
 * error about its own expectation.
 *
 * It does **not** loosen any assertion about behaviour, and it is not for testing the deadline itself:
 * `connector.test.ts` pins its own short bounds on purpose, and
 * `terminal-deals.integration.test.ts`'s absent-connector case passes a deliberately tiny one, because
 * there the timeout *is* the subject.
 */
const TEST_BOUND_MS = 10_000

/**
 * **A rejected read says why** (day 23B-1b, D-327). `createTerminalSource` turns every rejected `fetch` into
 * `absent` and keeps no cause — right for the product, where any of them means "not there". In a test it hid the
 * cause of 23B-1's flake for a session: `expected 'absent' to be 'present'`, and nothing else. This prints the
 * rejection and its cause beside the failing test before the source turns it into `absent`; it changes no answer.
 */
const sayingWhy: typeof fetch = async (input, init) => {
  try {
    return await fetch(input, init)
  } catch (error: unknown) {
    const cause = (error as { cause?: { code?: string; message?: string } }).cause
    const url = input instanceof Request ? input.url : input.toString()
    console.error(`connectorAt: ${url} rejected — ${String(error)}; cause: ${String(cause?.code ?? cause?.message)}`)
    throw error
  }
}

export function connectorAt(url: string): TerminalSource {
  return createTerminalSource(url, sayingWhy, TEST_BOUND_MS, TEST_BOUND_MS, TEST_BOUND_MS)
}
