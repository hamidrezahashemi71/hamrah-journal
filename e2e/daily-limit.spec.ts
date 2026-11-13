import { expect, test, type Page } from '@playwright/test'

import { dialogClosed, openADay, pressAPlayIfAsked, saveSettings, unfoldAll } from './helpers.ts'
import { accountOnPage, loss, patchAccount, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The daily loss limit** (14, D-205): today's net loss against the balance the day started from — advice on the
 * day and on a new plan, a quiet mark on a past day, silence without a limit, and never in the way of a save.
 *
 * By hand, on a $10,000.00 account with a 3.00% limit: a $120.00 loss is 1.20%; $200.00 more is 3.20%, past it.
 */
const dialog = (page: Page) => page.getByRole('dialog')
const dayPanel = (page: Page) => page.getByRole('tabpanel')

/**
 * A day, read fresh. A hash change alone keeps the document — and with it the account as it was read before the
 * spec patched its limit — so the page is reloaded, as a person arriving from the accounts screen would remount it.
 */
async function goToDay(page: Page, accountId: string, day: string): Promise<void> {
  await page.goto(`/#/accounts/${accountId}/${day.slice(0, 7)}?day=${day}`)
  await page.reload()
  await unfoldAll(page) // a day opens folded since day 17 §5: this spec reads what is inside a card
  await expect(page.getByRole('button', { name: '#plan' })).toBeEnabled()
}

test('today: the loss so far, on the day and on a new plan — and past the limit, the plan still saves', async ({ page }) => {
  await openADay(page, 'Daily limit today')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  await patchAccount(page, accountId, { daily_loss_max_bp: 300 })
  await postCard(page, loss(accountId, today, 12_000))
  await goToDay(page, accountId, today)

  await expect(dayPanel(page)).toContainText('Down 1.20% today. Your daily limit is 3.00%.')
  await page.getByRole('button', { name: '#plan' }).click()
  await expect(dialog(page)).toContainText('Down 1.20% today. Your daily limit is 3.00%.')
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await dialogClosed(page)

  await postCard(page, loss(accountId, today, 20_000))
  await goToDay(page, accountId, today)
  const reached = 'Down 3.20% today — at or past your 3.00% daily limit. Your rule says stop for today.'
  await expect(dayPanel(page)).toContainText(reached)

  // The warning is advice: the plan he writes anyway is recorded (B1).
  await page.getByRole('button', { name: '#plan' }).click()
  await expect(dialog(page)).toContainText(reached)
  await dialog(page).getByLabel('Notes', { exact: true }).fill('Revenge setup — writing it down anyway')
  await pressAPlayIfAsked(page) // PLAY-1A (D-992): a #plan saves with a play pressed
  await dialog(page).getByRole('button', { name: 'Add Plan' }).click()
  await dialogClosed(page)
  await expect(page.locator('ol > li').filter({ hasText: '#plan' })).toContainText('writing it down anyway')
})

test("a past day: a mark only when it went past the limit, measured from that day's own start", async ({ page }) => {
  await openADay(page, 'Daily limit past')
  const accountId = accountOnPage(page)
  const { today, yesterday } = todayAndYesterday()
  await patchAccount(page, accountId, { daily_loss_max_bp: 300 })

  // Yesterday lost $400.00 of $10,000.00: 4.00%. Today starts at $9,600.00 and has lost nothing.
  await postCard(page, loss(accountId, yesterday, 40_000))
  await goToDay(page, accountId, yesterday)
  await expect(dayPanel(page)).toContainText('down 4.00% · over 3.00% daily max')
  await expect(dayPanel(page)).not.toContainText('today')

  await goToDay(page, accountId, today)
  await expect(dayPanel(page)).not.toContainText('daily')
  await page.getByRole('button', { name: '#plan' }).click()
  await expect(dialog(page)).not.toContainText('daily limit')
})

test('a past day under the limit, and an account with no limit, say nothing', async ({ page }) => {
  await openADay(page, 'Daily limit silent')
  const accountId = accountOnPage(page)
  const { today, yesterday } = todayAndYesterday()

  // No limit set (an account made through the form has none): a losing day is only a losing day.
  await postCard(page, loss(accountId, today, 50_000))
  await goToDay(page, accountId, today)
  await expect(page.locator('ol > li').filter({ hasText: '#result' })).toHaveCount(1)
  await expect(dayPanel(page)).not.toContainText('daily')

  await patchAccount(page, accountId, { daily_loss_max_bp: 300 })
  await postCard(page, loss(accountId, yesterday, 10_000))
  await goToDay(page, accountId, yesterday)
  await expect(page.locator('ol > li').filter({ hasText: '#result' })).toHaveCount(1)
  await expect(dayPanel(page)).not.toContainText('daily')
})

test('the limit is set on the account’s own boxes, empty means none, and it reads back as typed', async ({ page }, testInfo) => {
  // Both projects write to one journal; the row is found by a name only this project uses.
  const name = `Daily limit form (${testInfo.project.name})`
  await openADay(page, name)
  const accountId = accountOnPage(page)

  await page.getByRole('button', { name: 'Accounts' }).click()
  // UX-6B (D-820): the row's pencil opens the account in Settings → «حساب», where its one «ذخیره» writes it.
  await page.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Edit' }).click()
  await expect(page.locator('[data-settings-pane="account"]')).toBeVisible()
  const box = page.getByLabel('Max loss per day (%)', { exact: true })
  await expect(box, 'a new account has no limit').toHaveValue('')
  await box.fill('2.50')
  await saveSettings(page, 'account')
  await expect(page.locator('[data-settings-save]')).toBeDisabled()

  const saved = (await (await page.request.get(`/api/accounts/${accountId}`)).json()) as { daily_loss_max_bp: unknown }
  expect(saved.daily_loss_max_bp).toBe(250)

  await page.goto('/#/accounts')
  await page.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Edit' }).click()
  await expect(box).toHaveValue('2.50')
  await box.fill('')
  await saveSettings(page, 'account')
  await expect(page.locator('[data-settings-save]')).toBeDisabled()
  const cleared = (await (await page.request.get(`/api/accounts/${accountId}`)).json()) as { daily_loss_max_bp: unknown }
  expect(cleared.daily_loss_max_bp).toBeNull()
})
