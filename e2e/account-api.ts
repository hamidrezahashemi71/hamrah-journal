import { expect, type Page } from '@playwright/test'

import { localDay } from '../shared/time.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **An account made through the API the form posts to** (14f) — for specs that run under `fa`, where `openADay`
 * cannot find the English accounts screen, and for specs whose subject is the account's rules. $10,000.00, as the
 * rest of the suite. The shape is `direction.spec.ts`' `openADayByApi`; a new file so no existing spec is edited.
 */
export async function accountByApi(
  page: Page,
  name: string,
  rules: { risk_pct_max_bp: number | null; rr_min_hundredths: number | null },
): Promise<string> {
  const response = await page.request.post('/api/accounts', {
    data: {
      name,
      account_type: 'PROP',
      broker: 'FTMO',
      currency: 'USD',
      opened_on: localDay(),
      initial_balance_minor: 1_000_000,
      ...rules,
    },
  })
  expect(response.ok(), `the account was created: ${await response.text()}`).toBe(true)
  return ((await response.json()) as { id: string }).id
}

/**
 * The account's day, freshly loaded and ready for a card. Opened directly, never after `/`: the app's own redirect
 * from `/` to an account can land after a hash change and leave the page on another account (seen in 14f).
 */
export async function openDayOf(page: Page, accountId: string, day: string): Promise<void> {
  await page.goto(`/#/accounts/${accountId}/${day.slice(0, 7)}?day=${day}`)
  await page.reload()
  await expect(page).toHaveURL(new RegExp(`/accounts/${accountId}/`))
  // Enabled, not merely visible (D-090); the name matches under `fa` too, where it carries a shortcut suffix.
  await expect(newCardButton(page, 'PLAN')).toBeEnabled()
}
