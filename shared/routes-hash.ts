/**
 * **A day's link, as the app's hash router reads it** (FIELD-1C, D-589) — the one builder of `#/accounts/:id/:month?day=`,
 * moved here whole from `client/app/routes.ts` so a reminder's Telegram message links to the same address the sidebar
 * does, without the server importing the client (`server/client-imports.test.ts` keeps that door its old width).
 * `routeToHash` calls it; `parseRoute` is its inverse and stays in the client. `card` (SEARCH-1 commit 4, D-1178): the
 * card the day opens on, gone to once and then dropped from the address — a reminder's link never names one.
 */
export function monthHash(accountId: string, month: string, day: string | null, card: string | null = null): string {
  const query = [day === null ? null : `day=${day}`, card === null ? null : `card=${encodeURIComponent(card)}`].filter((part): part is string => part !== null)
  return `#/accounts/${accountId}/${month}${query.length === 0 ? '' : `?${query.join('&')}`}`
}
