/**
 * **A day's link, as the app's hash router reads it** (FIELD-1C, D-589) — the one builder of `#/accounts/:id/:month?day=`,
 * moved here whole from `client/app/routes.ts` so a reminder's Telegram message links to the same address the sidebar
 * does, without the server importing the client (`server/client-imports.test.ts` keeps that door its old width).
 * `routeToHash` calls it; `parseRoute` is its inverse and stays in the client.
 */
export function monthHash(accountId: string, month: string, day: string | null): string {
  const suffix = day === null ? '' : `?day=${day}`
  return `#/accounts/${accountId}/${month}${suffix}`
}
