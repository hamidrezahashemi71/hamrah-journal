/**
 * **The one header a secret's reveal must carry** (UX-7 item 1, D-846). The page sends it with the press of the eye or
 * the copy icon; a page of another site cannot — a custom header turns its fetch into a preflight the journal never
 * approves. With the loopback `Host` check beside it (`server/http/reveal-guard.ts`), a secret is read back only by
 * his own page, on his own machine.
 */
export const REVEAL_HEADER = 'X-Hamrah-Reveal'
