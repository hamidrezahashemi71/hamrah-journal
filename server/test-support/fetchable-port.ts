import { createServer, type AddressInfo, type Server } from 'node:net'

/**
 * **A fake connector listens on a port `fetch` will actually call** (day 23B-1b, D-327).
 *
 * The Fetch Standard refuses a fixed list of "bad ports" before connecting (https://fetch.spec.whatwg.org/#port-blocking),
 * and Node's `fetch` follows it: `TypeError: fetch failed`, cause `bad port`, in about a millisecond. This machine
 * hands out listening ports from a low range, and that range holds several of them (5060, 6000, 6665–6669, 10080 …).
 * So now and then `listen(0)` gave a fake a port no read could reach, `connector.ts` answered `absent` as it must for
 * any rejected fetch, and a test about something else failed with `expected 'absent' to be 'present'` (23B-1's full
 * run). It was **measured, not a timeout**: under six parallel integration runs with every rejection logged, the one
 * rejection no test asked for was `http://127.0.0.1:10080/deals … bad port`.
 *
 * The real connector's port (18813) is not on the list; this is a harness fact, so the fix is here.
 */
export const FETCH_BAD_PORTS: ReadonlySet<number> = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103, 104, 109, 110,
  111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531, 532,
  540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061,
  6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
])

const ATTEMPTS = 20

/**
 * Listens on `first` (an ephemeral port by default) and returns the port — **never one of the bad ports**: such a
 * port is released and another asked for. `first` exists so the test can hand it a bad port and see it refused.
 */
export async function listenFetchable(server: Server, first = 0): Promise<number> {
  let wanted = first
  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(wanted, '127.0.0.1', () => {
        server.off('error', reject)
        resolve()
      })
    })
    const { port } = server.address() as AddressInfo
    if (!FETCH_BAD_PORTS.has(port)) return port
    await new Promise<void>((resolve) => { server.close(() => { resolve() }) })
    wanted = 0
  }
  throw new Error(`no port fetch will call after ${String(ATTEMPTS)} attempts`)
}

/**
 * **A free port `fetch` will call, for a child process to listen on** (FLAKY-2, D-976): chosen here, given back, then
 * named to the child — so the child starts once. A child that counts its own starts (the replay, D-754) must never be
 * started a second time to escape a bad port. `first` as in `listenFetchable`.
 */
export async function reserveFetchablePort(first = 0): Promise<number> {
  const probe = createServer()
  const port = await listenFetchable(probe, first)
  await new Promise<void>((resolve) => { probe.close(() => { resolve() }) })
  return port
}

/**
 * **A free port `fetch` refuses**, for a test to offer first and see refused (D-976; lifted from `replay.integration.test.ts`
 * for the simulator's instance too, D-1204). `except` keeps two calls from naming the same one.
 */
export async function freeRefusedPort(except: readonly number[] = []): Promise<number> {
  for (const port of [...FETCH_BAD_PORTS].filter((candidate) => candidate >= 1024 && !except.includes(candidate))) {
    const free = await new Promise<boolean>((resolve) => {
      const probe = createServer()
      probe.once('error', () => { resolve(false) })
      probe.listen(port, '127.0.0.1', () => { probe.close(() => { resolve(true) }) })
    })
    if (free) return port
  }
  throw new Error('no port fetch refuses is free on this machine — the case cannot be forced')
}
