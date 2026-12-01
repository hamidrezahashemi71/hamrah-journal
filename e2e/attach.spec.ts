import { expect, test, type Locator, type Page } from '@playwright/test'

import { openADay, readScreen, unfoldAll } from './helpers.ts'
import { accountOnPage, postCard, todayAndYesterday } from './journal-api.ts'

/**
 * **One card drawn under an older one** (LIVE-1 AMENDMENT A, owner's rulings of 2026-11-02 14:39/14:42): dragged by its
 * kind chip onto a card ABOVE it, it is drawn under it — indented, with its connector, visibly smaller (A 4); dragged
 * onto a card below, nothing happens (A 2); the «…» menu's tick is the keyboard's way; one press takes it back out,
 * with the strip's fifteen seconds to undo (A 3, P5). Both projects run it, so both directions: the indent is a logical
 * property, and on an RTL page it runs from the right.
 */
/** The three notes, and each one's id by its text — «زیر کارتی قدیمی‌تر» names a card by time, kind and reference, not words (UX-11 item 4). */
async function threeNotes(page: Page): Promise<Record<string, string>> {
  await openADay(page, 'Attach')
  const accountId = accountOnPage(page)
  const { today } = todayAndYesterday()
  const ids: Record<string, string> = {}
  for (const [time, body] of [['09:00', 'Asia range.'], ['10:00', 'Swept the high.'], ['11:00', 'Waiting for the retest.']] as const) {
    ids[body] = (await postCard(page, { account_id: accountId, kind: 'NOTE', day: today, occurred_at: `${today}T${time}:00+03:30`, body })).id
  }
  await page.reload()
  await expect(page.locator('ol > li')).toHaveCount(3)
  await unfoldAll(page)
  return ids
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

/**
 * **On one chip, a press that moves is a drag and one that does not is a read** (UX-8 B2, his item of 2026-11-04,
 * D-981). Reproduced before the fix, in Chromium with the mouse: a press moved 3–4 px and released opened the read
 * screen over the card he meant to drag. Now that opens nothing; the press released in place still reads; the press
 * carried onto the card above still attaches — and no read screen opens on the way.
 */
test('on the same chip: released in place it reads, moved a few px it opens nothing, carried onto the card above it attaches', async ({ page }) => {
  await threeNotes(page)
  const centre = async (text: string, selector: string): Promise<{ x: number; y: number }> => {
    const target = row(page, text).locator(selector).first()
    await row(page, 'Asia range.').scrollIntoViewIfNeeded()
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    if (box === null) throw new Error(`no ${selector} on «${text}»`)
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  let chip = await centre('Swept the high.', '[data-card-chip]')
  await page.mouse.move(chip.x, chip.y)
  await page.mouse.down()
  await page.mouse.up()
  await expect(readScreen(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(readScreen(page), 'Esc closes the read screen').toHaveCount(0)

  chip = await centre('Swept the high.', '[data-card-chip]')
  await page.mouse.move(chip.x, chip.y)
  await page.mouse.down()
  await page.mouse.move(chip.x + 3, chip.y + 2)
  await page.mouse.up()
  await page.waitForTimeout(500) // the read screen opens a moment after a click; give it the chance it must not take
  await expect(readScreen(page), 'a press moved 3-4 px and released opens nothing').toHaveCount(0)

  chip = await centre('Swept the high.', '[data-card-chip]')
  const above = await centre('Asia range.', 'article')
  await page.mouse.move(chip.x, chip.y)
  await page.mouse.down()
  await page.mouse.move(above.x, above.y, { steps: 10 })
  await page.mouse.up()
  await expect(row(page, 'Swept the high.')).toHaveAttribute('data-nest', '1')
  await expect(readScreen(page), 'a drag opens no read screen').toHaveCount(0)
})

test('the «…» tick draws it under a card above; one press takes it back out, and the strip’s undo draws it under again', async ({ page }) => {
  const ids = await threeNotes(page)
  const newest = row(page, 'Waiting for the retest.')

  // The keyboard's way: the card's «…», ticking the card above it may go under — the list folded until one press opens
  // it, and the menu stays open (UX-10A item 1).
  await newest.locator('[data-card-chip]').hover()
  await newest.locator('[data-card-menu]').click()
  await expect(page.locator('[data-attach-fold]')).toHaveAttribute('data-attach-fold', 'folded')
  await expect(page.locator('[data-attach-fold]')).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('[data-attach-option]')).toHaveCount(0)
  await page.locator('[data-attach-fold]').click()
  await expect(page.locator('[data-attach-fold]')).toHaveAttribute('aria-expanded', 'true')
  // Newest first, each row its time, kind and reference — whatever the day's order (UX-11 item 4, his answer).
  await expect(page.locator('[data-attach-option]')).toHaveText([/^10:00 · Note · N-[0-9A-Z]{5}$/, /^09:00 · Note · N-[0-9A-Z]{5}$/])
  await page.locator(`[data-attach-option="${ids['Swept the high.'] ?? ''}"]`).click()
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

/**
 * UX-12 item 7 (D-1115): a card made under another, from that card — by a right click on its ground and by its «…». Both
 * projects run it, so both directions: the menu opens where he pressed. Red-proofs, each against this file alone: the menu on
 * his words too; Shift ignored; the save without `under_card_id` (drawn at the day's level).
 */
test('a right click on a card, or its «…», makes a card under it — and the browser keeps its own menu where it matters', async ({ page }) => {
  await threeNotes(page)
  const parent = row(page, 'Swept the high.')
  const menu = page.locator('[data-point-menu]')
  const entry = (kind: string): Locator => page.locator(`[data-point-menu] [data-under-kind="${kind}"]`)

  // On his words, and with Shift anywhere, the browser's own: nothing of ours opens, and nothing is prevented.
  const prevented = (target: Locator, shiftKey = false): Promise<boolean> =>
    target.evaluate((element, shift) => !element.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, shiftKey: shift, clientX: 10, clientY: 10 })), shiftKey)
  expect(await prevented(parent.locator('[data-prose]'))).toBe(false)
  expect(await prevented(parent.locator('[data-card-header]'), true)).toBe(false)
  await expect(menu).toHaveCount(0)

  // On the header: the menu, where he pressed. Esc closes it with nothing written, the keyboard on the card's «…».
  // In the window first: a mouse pressed at a place below it presses nothing.
  await parent.locator('[data-card-header]').evaluate((element) => { element.scrollIntoView({ block: 'center' }) })
  const header = await parent.locator('[data-card-header]').boundingBox()
  const press = { x: (header?.x ?? 0) + (header?.width ?? 0) / 2, y: (header?.y ?? 0) + (header?.height ?? 0) / 2 }
  await page.mouse.click(press.x, press.y, { button: 'right' })
  await expect(menu).toBeVisible()
  await expect(menu.getByRole('menuitem')).toHaveText(['Analysis under this card', 'Note under this card'])
  const box = await menu.boundingBox()
  const rtl = (await page.evaluate(() => document.documentElement.dir)) === 'rtl'
  const edge = rtl ? (box?.x ?? 0) + (box?.width ?? 0) : (box?.x ?? 0)
  expect(Math.abs(edge - press.x)).toBeLessThanOrEqual(8)
  expect(Math.abs((box?.y ?? 0) - press.y)).toBeLessThanOrEqual(8)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(parent.locator('[data-card-menu]')).toBeFocused()
  await expect(page.locator('ol > li')).toHaveCount(3)

  // A note, written with the keyboard: saved already under the card.
  await page.mouse.click(press.x, press.y, { button: 'right' })
  await entry('NOTE').click()
  await expect(page.getByRole('dialog', { name: 'New Note' })).toBeVisible()
  await page.keyboard.type('Held through the news.')
  await page.keyboard.press('Control+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await unfoldAll(page)
  await expect(row(page, 'Held through the news.')).toHaveAttribute('data-nest', '1')
  // Drawn right after its parent, by the attach and not by its time.
  const texts = await page.locator('ol > li [data-prose]').allTextContents()
  expect(texts[texts.indexOf('Swept the high.') + 1]).toBe('Held through the news.')

  // The «…» holds the same two; a form closed writes nothing.
  await row(page, 'Asia range.').locator('[data-card-chip]').hover()
  await row(page, 'Asia range.').locator('[data-card-menu]').click()
  await page.locator('[data-card-menu-content] [data-under-kind="ANALYSIS"]').click()
  await expect(page.getByRole('dialog', { name: 'New Analysis' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('ol > li')).toHaveCount(4)
})
