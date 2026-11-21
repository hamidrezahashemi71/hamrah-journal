import type { Context } from 'hono'

import { REVEAL_HEADER } from '../../shared/secret-reveal.ts'
import { factsOf, refusalOf } from './local-request.ts'

/**
 * **Whether a secret may be read back to this request** (UX-7 item 1, D-846) — the executor token and the Telegram
 * token, on his explicit press, through the one route of each. The journal's own rule first (`local-request.ts`, SEC-1
 * D-1059), at its widest: the request names this machine and comes from his page, whatever its method. Then it carries
 * `REVEAL_HEADER`, which no page of another site can send without a preflight the journal never answers. Null when it
 * may; else the 403 to give.
 */
export function revealRefused(c: Context): Response | null {
  if (refusalOf(factsOf(c), 'every') === null && c.req.header(REVEAL_HEADER) === '1') return null
  return c.json({ error: 'a secret is read back only by his own page, on his press' } as const, 403)
}

/** A revealed secret is never kept by a cache between the server and the page. */
export const NO_STORE = { 'Cache-Control': 'no-store' } as const
