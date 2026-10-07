import net from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'

import { assertPortFree, PortTaken } from './listen.ts'

/**
 * A real socket, so this is an integration test rather than a unit one.
 *
 * **Every port here is ephemeral** — `listen(0)` and read it back, the shape the three terminal
 * integration tests already use. Nothing in this file names a port, which is the same rule the thing
 * it tests exists to enforce: a test that hard-coded one could collide with the machine it runs on,
 * and on this machine the thing it would collide with is his journal.
 */
const open: net.Server[] = []

afterEach(async () => {
  await Promise.all(
    open.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve()
          })
        }),
    ),
  )
})

/** A listener on a port the OS picked, and that port. */
async function holder(): Promise<{ server: net.Server; port: number }> {
  const server = net.createServer()
  open.push(server)

  const port = await new Promise<number>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve((server.address() as AddressInfo).port)
    })
  })

  return { server, port }
}

/** A port nothing is on: take one, then give it back. */
async function freePort(): Promise<number> {
  const { server, port } = await holder()
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve()
    })
  })
  return port
}

describe('assertPortFree', () => {
  it('resolves for a port nothing is listening on', async () => {
    await expect(assertPortFree(await freePort())).resolves.toBeUndefined()
  })

  it('throws PortTaken for a port that is held', async () => {
    const { port } = await holder()

    await expect(assertPortFree(port)).rejects.toBeInstanceOf(PortTaken)
  })

  /**
   * **The probe must give the port back.** It exists so that `main.ts` can refuse *before* opening the
   * database; if it kept the socket, the `serve()` that follows would then fail on the port this very
   * function just said was free — a self-inflicted EADDRINUSE, and a particularly confusing one.
   */
  it('releases the port it probed, so the real server can still bind it', async () => {
    const port = await freePort()

    await assertPortFree(port)

    // If the probe were still holding it, this would throw.
    const server = net.createServer()
    open.push(server)
    await expect(
      new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, '127.0.0.1', () => {
          resolve()
        })
      }),
    ).resolves.toBeUndefined()
  })

  /**
   * **It does not disturb whoever holds the port.** This is the whole point of a probe rather than a
   * remedy: the process on the other side may be the journal server, serving his real data.
   */
  it('leaves the holder listening', async () => {
    const { server, port } = await holder()

    await expect(assertPortFree(port)).rejects.toBeInstanceOf(PortTaken)

    expect(server.listening, 'the holder is still listening after being probed').toBe(true)
  })

  describe('the message', () => {
    it('says the journal was not migrated and names a port of its own as the remedy', async () => {
      const { port } = await holder()

      const refused = await assertPortFree(port).catch((cause: unknown) => cause)

      expect(refused).toBeInstanceOf(PortTaken)
      const message = (refused as PortTaken).message
      expect(message).toContain(String(port))
      expect(message).toContain('nothing was migrated')
      expect(message).toContain('untouched')
      expect(message).toContain('PORT=8788 pnpm dev')
    })

    /**
     * The regression that matters. The text this replaced recommended
     * `install-startup.ps1 -Stop`, and following it killed the journal server and the connector twice
     * on 2026-10-07 (D-291). It must not come back.
     */
    it('recommends nothing destructive, and says to leave the journal server running', async () => {
      const { port } = await holder()

      const message = await assertPortFree(port).then(
        () => '',
        (cause: unknown) => (cause as Error).message,
      )

      expect(message).not.toContain('-Stop')
      expect(message).not.toContain('install-startup')
      expect(message.toLowerCase()).not.toContain('kill')
      expect(message).toContain('Leave it running')
    })
  })
})
