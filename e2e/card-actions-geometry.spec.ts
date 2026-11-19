import { expect, test, type Page } from '@playwright/test'

import { THEME_STORAGE_KEY } from '../client/app/theme.ts'
import { openADay, unfoldAll } from './helpers.ts'
import { accountOnPage, goldPlan, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **Edit and Delete sit in one fixed corner of every card** (UX-1 item 1, D-362). They used to follow the header's
 * content: right after the hashtag on a note, at the far edge on a result, and wherever an amount left them — so the
 * place to press moved from card to card. Now each card's Delete, and Edit beside it, keeps the same distance from the
 * card's inline-end edge and from its top: across kinds, with or without a rail, with an extra action (an open plan's
 * "Record the trade" — "Set aside" left the header for the plan's body with UX-11A1, D-1029), folded and open, in both
 * themes. Both projects run this, so both directions.
 */

interface Corner {
  readonly fromEnd: number
  readonly fromTop: number
}

async function cornersOf(page: Page, selector: string): Promise<Corner[]> {
  return page.locator('article').evaluateAll(
    (articles, [target, rtl]) =>
      articles.map((article) => {
        const button = article.querySelector(target)
        if (button === null) throw new Error(`a card without ${String(target)}`)
        const card = article.getBoundingClientRect()
        const box = button.getBoundingClientRect()
        return { fromEnd: rtl === true ? box.left - card.left : card.right - box.right, fromTop: box.top - card.top }
      }),
    [selector, (await page.locator('html').getAttribute('dir')) === 'rtl'] as const,
  )
}

function expectOneCorner(corners: readonly Corner[], what: string): void {
  expect(corners.length, `${what}: every card was measured`).toBeGreaterThanOrEqual(5)
  const [first] = corners
  if (first === undefined) throw new Error('no card')
  for (const [index, corner] of corners.entries()) {
    expect(Math.abs(corner.fromEnd - first.fromEnd), `${what}: card ${String(index + 1)} from the inline end`).toBeLessThan(0.5)
    expect(Math.abs(corner.fromTop - first.fromTop), `${what}: card ${String(index + 1)} from the top`).toBeLessThan(0.5)
  }
}

for (const theme of ['dark', 'light'] as const) {
  test(`Edit and Delete keep one corner on every kind, folded and open (${theme})`, async ({ page }) => {
    await page.addInitScript(([key, value]) => { window.localStorage.setItem(key, value) }, [THEME_STORAGE_KEY, theme] as const)
    await openADay(page, `Corner ${theme}`)
    const accountId = accountOnPage(page)
    const { today } = todayAndYesterday()
    await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, body: 'A note whose words run on well past the width of the column, '.repeat(3) })
    await postCard(page, { account_id: accountId, kind: 'ANALYSIS', day: today, body: 'An analysis', timeframe: 'H4' })
    /** An open plan with no order behind it: it carries the extra action, before Edit. */
    await postCard(page, goldPlan(accountId, today, 439_000, 10))
    await postCard(page, { ...goldPlan(accountId, today, 439_000, 1), kind: 'TRADE' })
    /** A rail row, with a six-figure amount in its header. */
    await postCard(page, { account_id: accountId, kind: 'RESULT', day: today, profit_minor: 12_345_678, loss_minor: 0, body: 'Paid' })
    await page.reload()
    await expect(page.locator('article')).toHaveCount(5)
    // The plan carries it — on the header when it fits, in «…» when not (WRAP-3-LIVE item 3, D-762); either way, one.
    await expect(page.locator('[data-action-item]').filter({ hasText: 'Record the trade' })).toHaveCount(1)

    expectOneCorner(await cornersOf(page, '[data-card-delete]'), 'Delete, folded')
    expectOneCorner(await cornersOf(page, '[data-card-edit]'), 'Edit, folded')
    const folded = await cornersOf(page, '[data-card-delete]')

    await unfoldAll(page)
    expectOneCorner(await cornersOf(page, '[data-card-delete]'), 'Delete, open')
    expectOneCorner(await cornersOf(page, '[data-card-edit]'), 'Edit, open')
    const open = await cornersOf(page, '[data-card-delete]')
    expect(Math.abs((open[0]?.fromEnd ?? 0) - (folded[0]?.fromEnd ?? 1)), 'the same corner folded and open').toBeLessThan(0.5)
    expect(Math.abs((open[0]?.fromTop ?? 0) - (folded[0]?.fromTop ?? 1)), 'the same corner folded and open').toBeLessThan(0.5)
  })
}
