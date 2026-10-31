import type { Context } from 'hono'

import { REVEAL_HEADER } from '../../shared/secret-reveal.ts'

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** The `Host` a request named, without its port — what a DNS-rebinding page cannot make loopback. */
function hostnameOf(host: string | undefined): string | null {
  if (host === undefined || host === '') return null
  const bracketed = /^(\[[^\]]+\])(?::\d+)?$/.exec(host)
  if (bracketed !== null) return bracketed[1] ?? null
  return host.split(':')[0] ?? null
}

/**
 * **Whether a secret may be read back to this request** (UX-7 item 1, D-846) — the executor token and the Telegram
 * token, on his explicit press, through the one route of each. Two checks, both needed: the request names this machine
 * (`Host` is loopback — a rebound name is not), and it carries `REVEAL_HEADER`, which no page of another site can send
 * without a preflight the journal never answers. Null when it may; else the 403 to give.
 */
export function revealRefused(c: Context): Response | null {
  // The node server builds the URL from the `Host` it was sent; a request made in-process carries the URL's own.
  const hostname = hostnameOf(c.req.header('host') ?? new URL(c.req.url).host)
  const local = hostname !== null && LOOPBACK.has(hostname.toLowerCase())
  if (local && c.req.header(REVEAL_HEADER) === '1') return null
  return c.json({ error: 'a secret is read back only by his own page, on his press' } as const, 403)
}

/** A revealed secret is never kept by a cache between the server and the page. */
export const NO_STORE = { 'Cache-Control': 'no-store' } as const
