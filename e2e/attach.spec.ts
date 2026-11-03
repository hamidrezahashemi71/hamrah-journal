import { expect, test, type Locator, type Page } from '@playwright/test'

import { openADay, unfoldAll } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **One card drawn under an older one** (LIVE-1 AMENDMENT A, owner's rulings of 2026-11-02 14:39/14:42): dragged by its
 * kind chip onto a card ABOVE it, it is drawn under it — indented, with its connector, visibly smaller (A 4); dragged
 * onto a card below, nothing happens (A 2); the «…» menu's tick is the keyboard's way; one press takes it back out,
 * with the strip's fifteen seconds to undo (A 3, P5). Both projects run it, so both directions: the indent is a logical
 * property, and on an RTL page it runs from the right.
 */
async function threeNotes(page: Page): Promise<void> {
  await openADay(page, 'Attach')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  for (const [time, body] of [['09:00', 'Asia range.'], ['10:00', 'Swept the high.'], ['11:00', 'Waiting for the retest.']] as const) {
    await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T${time}:00+03:30`, body })
  }
  await page.reload()
  await expect(page.locator('ol > li')).toHaveCount(3)
  await unfoldAll(page)
}

const row = (page: Page, text: string): Locator => page.locator('ol > li').filter({ hasText: text })

/** The row's indent from its own start edge, and its text's size — measured, in whichever direction the page runs. */
async function shape(item: Locator): Promise<{ inset: number; textSize: number; connector: string }> {
  return item.evaluate((li) => {
    const article = li.querySelector('article')
    const prose = li.querySelector('[data-prose]')
    if (article === null || prose === null) throw new Error('a row without its card or its text')
    const rtl = getComputedStyle(li).direction === 'rtl'
    const box = li.getBoundingClientRect()
    const card = article.getBoundingClientRect()
    return {
      inset: Math.round(rtl ? box.right - card.right : card.left - box.left),
      textSize: Number.parseFloat(getComputedStyle(prose).fontSize),
      connector: getComputedStyle(li, '::before').content,
    }
  })
}

test('a card dragged up onto an older one is drawn under it — indented, smaller, with its connector; dragged down, nothing', async ({ page }) => {
  await threeNotes(page)
  const parent = await shape(row(page, 'Asia range.'))

  await row(page, 'Swept the high.').locator('[data-card-chip]').dragTo(row(page, 'Asia range.').locator('article'))

  await expect(row(page, 'Swept the high.')).toHaveAttribute('data-nest', '1')
  const child = await shape(row(page, 'Swept the high.'))
  expect(child.inset).toBeGreaterThan(parent.inset)
  expect(child.textSize).toBeLessThan(parent.textSize)
  expect(child.connector).not.toBe('none')
  // Drawn right under its parent, in the day's own order.
  await expect(page.locator('ol > li [data-prose]')).toHaveText(['Asia range.', 'Swept the high.', 'Waiting for the retest.'])

  // Down onto a newer card: refused where it would land, so nothing moves.
  await row(page, 'Asia range.').locator('[data-card-chip]').dragTo(row(page, 'Waiting for the retest.').locator('article'))
  await expect(row(page, 'Asia range.')).not.toHaveAttribute('data-nest')
  await expect(row(page, 'Waiting for the retest.')).not.toHaveAttribute('data-nest')
})

test('the «…» tick draws it under a card above; one press takes it back out, and the strip’s undo draws it under again', async ({ page }) => {
  await threeNotes(page)
  const newest = row(page, 'Waiting for the retest.')

  // The keyboard's way: the card's «…», ticking the card above it may go under.
  await newest.locator('[data-card-chip]').hover()
  await newest.locator('[data-card-menu]').click()
  await page.locator('[data-attach-option]').filter({ hasText: 'Swept the high.' }).click()
  await page.keyboard.press('Escape')
  await expect(newest).toHaveAttribute('data-nest', '1')

  await newest.locator('[data-card-chip]').hover()
  await newest.locator('[data-card-detach]').click()
  await expect(newest).not.toHaveAttribute('data-nest')
  const strip = page.locator('[data-detach-strip]')
  await expect(strip).toBeVisible()

  await strip.getByRole('button', { name: 'Undo' }).click()
  await expect(newest).toHaveAttribute('data-nest', '1')
  await expect(strip).toHaveCount(0)
})
