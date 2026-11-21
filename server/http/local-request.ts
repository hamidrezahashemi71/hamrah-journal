import type { Context, MiddlewareHandler } from 'hono'

import { ANSWER_POLICY, CSP_HEADER, NOSNIFF } from '../../shared/security/csp.ts'

/**
 * **Every request is known to come from his own page** (SEC-1, D-1059; threat model H1, H1a). One rule, one function,
 * in front of every route — his journal's, the simulator's journal's and the shell's — and called by the two checks that
 * came before it (`reveal-guard.ts`, the simulator's supervisor), never copied.
 *
 * 1. **`Host` names this machine** — `127.0.0.1`, `localhost` or `[::1]`, any port, any case. A page that rebinds its
 *    own domain to 127.0.0.1 still sends that domain; reads are refused with writes.
 * 2. **Same-origin**, for every method but GET and HEAD **and for every `/api` request** (his plan-mode ruling Q2: the
 *    GETs that write — the day sync, the checklist, the simulator's status — are covered without a list). The browser's
 *    own word, `Sec-Fetch-Site`, must be `same-origin` or `none` (a typed address); without it, `Origin` must be this
 *    very origin (`null` is not). **A request with neither header is not a page's** (his ruling Q1): every browser
 *    sends `Origin` on a write and no page can remove it, so it is a program of his on this machine — the simulator's
 *    hand-over, the e2e runner's `request`, the release, a script — which the threat model accepts (T2); rule 1 holds.
 *
 * Behind Vite's proxy (`changeOrigin`) `Host` is the API's port and `Origin` the page's: there only `Sec-Fetch-Site`
 * passes, which every Chromium sends. A page or `/media` stays open to a navigation from another site (a Telegram link,
 * a bookmark): rule 2 never reaches a GET outside `/api`.
 */
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])
const SAFE_METHODS = new Set(['GET', 'HEAD'])
const SITES_OF_HIS_PAGE = new Set(['same-origin', 'none'])

/** What the rule reads from a request: the two headers no page can set, the `Host` and where it is going. */
export interface RequestFacts {
  readonly method: string
  readonly path: string
  /** The `Host` it named, port included — or, made in-process, its URL's. */
  readonly host: string | null
  readonly fetchSite: string | null
  readonly origin: string | null
}

/** `'writes-and-api'`: every route (rule 2 as above). `'every'`: rule 2 for every method — the reveals, the simulator. */
export type Reach = 'writes-and-api' | 'every'
export type Refusal = 'host' | 'cross-site'

/** The `Host` a request named, without its port — what a DNS-rebinding page cannot make loopback. */
export function hostnameOf(host: string | null): string | null {
  if (host === null || host === '') return null
  const bracketed = /^(\[[^\]]+\])(?::\d+)?$/.exec(host)
  if (bracketed !== null) return bracketed[1] ?? null
  return host.split(':')[0] ?? null
}

const underApi = (path: string): boolean => path === '/api' || path.startsWith('/api/')

function sameOrigin({ host, fetchSite, origin }: RequestFacts): boolean {
  if (fetchSite !== null) return SITES_OF_HIS_PAGE.has(fetchSite.toLowerCase())
  if (origin !== null) return host !== null && origin.toLowerCase() === `http://${host.toLowerCase()}`
  return true // neither header: not a page's request (Q1) — rule 1 alone admits it
}

/** Null when the request may go on; else which rule it broke. Pure. */
export function refusalOf(facts: RequestFacts, reach: Reach): Refusal | null {
  const hostname = hostnameOf(facts.host)
  if (hostname === null || !LOOPBACK.has(hostname.toLowerCase())) return 'host'
  const ruled = reach === 'every' || !SAFE_METHODS.has(facts.method.toUpperCase()) || underApi(facts.path)
  return ruled && !sameOrigin(facts) ? 'cross-site' : null
}

export function factsOf(c: Context): RequestFacts {
  return {
    method: c.req.method,
    path: c.req.path,
    // The node server builds the URL from the `Host` it was sent; a request made in-process carries the URL's own.
    host: c.req.header('host') ?? new URL(c.req.url).host,
    fetchSite: c.req.header('sec-fetch-site') ?? null,
    origin: c.req.header('origin') ?? null,
  }
}

const SAID: Readonly<Record<Refusal, string>> = {
  host: 'this journal answers only to this machine’s own name',
  'cross-site': 'only his journal’s own page may ask this',
}

/** The one refusal: 403, saying which rule, with every answer's headers. */
export function refused(c: Context, refusal: Refusal): Response {
  c.header(NOSNIFF[0], NOSNIFF[1])
  c.header(CSP_HEADER, ANSWER_POLICY)
  return c.json({ error: SAID[refusal] }, 403)
}

/** The rule alone at its widest, every method — for a mount that keeps its own word where its routes are (the simulator's). */
export const hisPageOnly: MiddlewareHandler = async (c, next) => {
  const refusal = refusalOf(factsOf(c), 'every')
  if (refusal !== null) return refused(c, refusal)
  await next()
  return undefined
}

/**
 * **First in front of every route** (`createApp`, the shell) — `server/start/routes.integration.test.ts` holds it there. After
 * the route: every answer is never sniffed, and — unless the route chose a page's or a screenshot's policy — never a page.
 */
export const localRequestGuard: MiddlewareHandler = async (c, next) => {
  const refusal = refusalOf(factsOf(c), 'writes-and-api')
  if (refusal !== null) return refused(c, refusal)
  await next()
  c.header(NOSNIFF[0], NOSNIFF[1])
  if (!c.res.headers.has(CSP_HEADER)) c.header(CSP_HEADER, ANSWER_POLICY)
  return undefined
}
