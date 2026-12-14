import { expect, test, type Page } from '@playwright/test'

import { accountByApi } from './account-api.ts'
import { toastOf } from './helpers.ts'
import { postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **«تغییر گروهی پلی», as he makes it** (SETUP-BULK-1, D-1190). From «آمار»: codes pasted as he keeps them — a date, a «#», commas, one
 * that is no code — a play pressed, and the preview names the card he did not paste with what brought it. Ctrl+Enter writes;
 * «واگرد» puts every play back; the next opening says so. Then, at 390 px, the dialog stands in the window and its two
 * buttons on one line. The rules — who moves, who is refused, all or nothing — are the server's tests.
 *
 * Red-proof, against this file alone: the toast's action left out — nothing to press, the plays stay.
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

interface Held { readonly id: string; readonly ref: string; readonly setup_id: string | null }

/** One plan and the two trades taken from it, all on «Main», and the page of their account's statistics. */
async function seeded(page: Page, name: string) {
  const { today } = todayAndYesterday()
  const accountId = await accountByApi(page, name, NO_RULES)
  const position = { account_id: accountId, day: today, timeframe: 'M5', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 416_000, stop_price_scaled: 415_500, target_price_scaled: 417_000, setup_id: 'NONE' } as const
  const plan = await postCard(page, { ...position, kind: 'PLAN', occurred_at: `${today}T09:00:00+03:30`, body: 'the plan' })
  const trades = [
    await postCard(page, { ...position, kind: 'TRADE', occurred_at: `${today}T09:30:00+03:30`, body: '', from_plan_card_id: plan.id }),
    await postCard(page, { ...position, kind: 'TRADE', occurred_at: `${today}T09:31:00+03:30`, body: '', from_plan_card_id: plan.id }),
  ]
  const cards = async (): Promise<readonly Held[]> => {
    const day = (await (await page.request.get(`/api/accounts/${accountId}/days/${today}`)).json()) as { cards: readonly Held[] }
    return [plan, ...trades].map(({ id }) => day.cards.find((card) => card.id === id) as Held)
  }
  await page.goto(`/#/stats?account=${accountId}`)
  return { accountId, cards }
}

test('pasted codes, one play, the preview, one press — and «واگرد»', async ({ page }, info) => {
  const { cards } = await seeded(page, `Bulk — ${info.project.name}`)
  const [plan, pasted, beside] = await cards()
  await page.locator('[data-play-bulk="open"]').click()
  const dialog = page.getByRole('dialog', { name: 'Change the play of many cards' })
  await expect(dialog).toContainText(`Bulk — ${info.project.name}`)
  await expect(dialog.locator('[data-play-bulk="codes"]'), 'ready to paste into').toBeFocused()
  await dialog.locator('[data-play-bulk="codes"]').fill(`16 Nov: #${pasted?.ref ?? ''}, T-M5YJ\n${(pasted?.ref ?? '').toLowerCase()}`)
  await expect(dialog.locator('[data-play-bulk="ignored"]')).toContainText('T-M5YJ')
  await expect(dialog.locator('[data-play-bulk="summary"]')).toHaveText('1 code · 1 found')
  await expect(dialog.locator('[data-says="pick"]')).toBeVisible()
  await expect(dialog.locator('[data-play-bulk="confirm"]')).toBeDisabled()

  const chip = dialog.locator('[data-chip]:not([data-chip="NONE"])').first()
  const play = await chip.getAttribute('data-chip')
  await chip.click()
  await expect(dialog.locator('[data-bulk-section="changing"] [data-bulk-row]')).toHaveCount(2)
  const pulled = dialog.locator('[data-bulk-section="pulled"] [data-bulk-row]')
  await expect(pulled).toHaveAttribute('data-bulk-row', beside?.ref ?? '')
  await expect(pulled.locator('[data-bulk-why]')).toHaveText(`a trade of ${plan?.ref ?? ''}`)
  await expect(dialog.locator('[data-play-bulk="confirm"]')).toHaveText('Change the play of 3 cards')
  await expect(dialog.locator('[data-play-bulk="confirm"]')).toBeEnabled()

  await page.keyboard.press('Control+Enter')
  await expect(dialog).toHaveCount(0)
  const toast = page.locator('[data-toast^="play-bulk-"]')
  await expect(toast.locator('[data-toast-text]')).toContainText('The play of 3 cards is now')
  expect((await cards()).map((card) => card.setup_id), 'a trade, its plan and the plan’s other trade').toEqual([play, play, play])
  await toast.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.locator('[data-toast^="play-bulk-undo-"] [data-toast-text]')).toHaveText('The last bulk change was taken back (3 cards)')
  expect((await cards()).map((card) => card.setup_id)).toEqual(['NONE', 'NONE', 'NONE'])

  await page.locator('[data-play-bulk="open"]').click()
  await expect(page.locator('[data-play-bulk="last"]')).toHaveAttribute('data-last', 'undone')
  await page.keyboard.press('Escape')
  await expect(dialog, 'nothing typed, nothing asked').toHaveCount(0)
})

test('at 390 px the dialog stands in the window, and the last change is taken back from it with his text kept', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 800 })
  const { cards } = await seeded(page, `Bulk 390 — ${info.project.name}`)
  const [, pasted] = await cards()
  const open = page.locator('[data-play-bulk="open"]')
  const codes = page.locator('[data-play-bulk="codes"]')
  await open.click()
  await codes.fill(pasted?.ref ?? '')
  await page.locator('dialog [data-chip]:not([data-chip="NONE"])').first().click()
  const confirm = page.locator('[data-play-bulk="confirm"]')
  await expect(confirm).toBeEnabled()
  const box = await page.locator('dialog[open]').boundingBox()
  expect(box !== null && box.x >= 0 && box.x + box.width <= 390 && box.y + box.height <= 800, 'the dialog inside the window').toBe(true)
  const [close, press] = [await page.locator('[data-play-bulk="close"]').boundingBox(), await confirm.boundingBox()]
  expect(close?.y, 'the two buttons on one line').toBe(press?.y)
  expect((press?.y ?? 900) + (press?.height ?? 0), 'in reach while the list scrolls').toBeLessThanOrEqual(800)
  const scroller = page.locator('[data-play-bulk="dialog"]')
  expect(await scroller.evaluate((element) => element.scrollWidth <= element.clientWidth), 'nothing scrolls sideways in it').toBe(true)
  await confirm.click()
  await expect(toastOf(page, 'play-bulk')).toHaveCount(0)
  await expect(page.locator('dialog[open]')).toHaveCount(0)

  await open.click()
  await codes.fill('T-ZZZZZ and what else he had typed')
  await page.locator('[data-play-bulk="undo"]').click()
  await expect(page.locator('[data-play-bulk="last"]')).toHaveAttribute('data-last', 'undone')
  await expect(codes, '«آمار» read its figures again behind it, and his text stands').toHaveValue('T-ZZZZZ and what else he had typed')
  expect((await cards()).map((card) => card.setup_id)).toEqual(['NONE', 'NONE', 'NONE'])
})
