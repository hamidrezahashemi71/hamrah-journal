import { expect, test, type Page } from '@playwright/test'

import { THEME_STORAGE_KEY } from '../client/app/theme.ts'
import { openADay, unfoldAll } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **The kind chip and the time are never covered** (WRAP-3-LIVE item 3, owner's ruling 2026-10-27, D-762). Seen live:
 * on a folded #plan the actions («ثبت معامله · این پلن را کنار گذاشتم · 🔔 · ویرایش · حذف») left only «n» of «#plan»,
 * and a #trade carrying a plan-link proposal showed no chip at all. The actions took their width even while unseen and
 * squeezed the chip out; now their slot is absolute in the corner and reaches the chip and no further.
 *
 * On every kind a page can write, folded and open, hovered and not, in both themes — and both projects run it, so
 * both directions — at the app's minimum window (640 px, D-368): the chip is whole inside its card, and neither it
 * nor the time meets the actions' box. A `#balance` is written only by a sync: it wears the same shell and actions.
 */
test.use({ viewport: { width: 640, height: 900 } })

interface Boxes {
  readonly chipWhole: boolean
  readonly chipMeetsSlot: boolean
  readonly timeMeetsSlot: boolean
  readonly slotInCard: boolean
}

async function boxesOf(page: Page): Promise<Boxes[]> {
  return page.locator('article').evaluateAll((articles) => {
    const meets = (a: DOMRect, b: DOMRect): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    return articles.map((article) => {
      const chip = article.querySelector('[data-card-chip]')
      const time = article.querySelector('time')
      const slot = article.querySelector('[data-card-actions]')
      if (chip === null || time === null || slot === null) throw new Error('a card without its chip, time or actions')
      const card = article.getBoundingClientRect()
      const chipBox = chip.getBoundingClientRect()
      // What clips the chip is its line's box: the chip is whole when that box holds all of it.
      const line = chip.parentElement?.getBoundingClientRect() ?? card
      const slotBox = slot.getBoundingClientRect()
      return {
        chipWhole: chipBox.width > 0 && chipBox.left >= Math.max(card.left, line.left) - 0.5 && chipBox.right <= Math.min(card.right, line.right) + 0.5,
        chipMeetsSlot: slotBox.width > 0 && meets(chipBox, slotBox),
        timeMeetsSlot: slotBox.width > 0 && meets(time.getBoundingClientRect(), slotBox),
        slotInCard: slotBox.left >= card.left - 0.5 && slotBox.right <= card.right + 0.5,
      }
    })
  })
}

async function expectChipsClear(page: Page, what: string): Promise<void> {
  const cards = page.locator('article')
  const count = await cards.count()
  expect(count, `${what}: every kind was drawn`).toBe(5)
  for (const hovered of [false, true]) {
    for (let index = 0; index < count; index += 1) {
      if (hovered) await cards.nth(index).locator('[data-card-chip]').hover()
      else await page.mouse.move(1, 1)
      const box = (await boxesOf(page))[index]
      const where = `${what}, card ${String(index + 1)}, ${hovered ? 'hovered' : 'at rest'}`
      expect(box, where).toEqual({ chipWhole: true, chipMeetsSlot: false, timeMeetsSlot: false, slotInCard: true })
    }
  }
}

for (const theme of ['dark', 'light'] as const) {
  test(`the kind chip and the time are never covered by the actions, on every kind (${theme})`, async ({ page }) => {
    await page.addInitScript(([key, value]) => { window.localStorage.setItem(key, value) }, [THEME_STORAGE_KEY, theme] as const)
    await openADay(page, `Chip ${theme}`, { unfolded: false })
    const accountId = accountOnPage(page)
    const { today } = todayAndYesterday()
    await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'A note whose words run on well past the width of the column, '.repeat(3) })
    await postCard(page, { account_id: accountId, kind: 'ANALYSIS', day: today, body: 'An analysis', timeframe: 'H4' })
    /** An open plan with no order: «Record the trade», the live day's long action («Set aside» is in its body since UX-11A1). */
    const plan = (await postCard(page, goldPlan(accountId, today, 439_000, 10))) as { id: string; occurred_at: string }
    const trade = (await postCard(page, { ...goldPlan(accountId, today, 439_000, 1), kind: 'TRADE' }))
    await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 12_345_678, loss_minor: 0, body: 'Paid' })
    // The 16:38 #trade: a plan-link proposal on it, stood in as `plan-to-trade.spec.ts` stands it in.
    await page.route('**/api/accounts/*/plan-proposals', async (route) => {
      await route.fulfill({ json: [{ trade_id: trade.id, plan_id: plan.id, plan_occurred_at: plan.occurred_at }] })
    })
    await page.reload()
    await expect(page.locator('[data-plan-proposal]')).toHaveCount(1)

    await expectChipsClear(page, 'folded')
    await unfoldAll(page)
    await expectChipsClear(page, 'open')

    // What did not fit is offered in «…», and pressing it there is pressing the action itself. Since UX-11A1 moved «Set
    // aside» into the plan's body, the plan's header holds all of its actions at 640 px; at the phone's width (390 px, a
    // window OPT-0 draws) its «Record the trade» and its icons are more than the header's room, so one is left over.
    await page.setViewportSize({ width: 390, height: 900 })
    const planCard = page.locator('article').filter({ has: page.locator('[data-card-chip]', { hasText: '#plan' }) })
    await planCard.locator('[data-card-chip]').hover()
    await planCard.locator('[data-card-menu]').click()
    const offered = page.locator('[data-card-menu-action]')
    await expect(offered.first()).toBeVisible()
    await page.keyboard.press('Escape')
  })
}
