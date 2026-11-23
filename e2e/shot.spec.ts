import { expect, test, type Page } from '@playwright/test'

import { openADay, unfoldAll } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **«منتظر عکس» — a picture into a card with no Ctrl+V** (SHOT-1 part B, D-1082). The journey a unit cannot hold: a real
 * clipboard written by the page, a return of the window's focus, the picture through the paste's own path and saved.
 * Armed by its press, the box ignores the picture already there and takes the next new one, then is off; Esc disarms
 * it with the card left open; off, a return reads nothing. The rules are `waitForImage.test.ts`'s.
 *
 * **What this cannot prove** (his hand tests, in the queue's BATCH 2 block): a return from another program — MetaTrader,
 * Win + Shift + S — firing in time for Chrome's read (here the return is a dispatched `focus`); the browser's first
 * permission question (granted here); MetaTrader's own copy offered to Chrome as an image.
 */

/** Counts the page's clipboard reads, so "off reads nothing" is a number, not a wait. */
async function countReads(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const clipboard = navigator.clipboard
    const read = clipboard.read.bind(clipboard)
    const counted = window as unknown as { shotReads: number }
    counted.shotReads = 0
    Object.defineProperty(clipboard, 'read', {
      configurable: true,
      value: (...args: Parameters<Clipboard['read']>) => {
        counted.shotReads += 1
        return read(...args)
      },
    })
  })
}

/** A small picture of one colour, written to the clipboard as a PNG — two colours, two pictures. */
async function copyPicture(page: Page, colour: string): Promise<void> {
  await page.evaluate(async (fill) => {
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 3
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('no canvas')
    context.fillStyle = fill
    context.fillRect(0, 0, 4, 3)
    const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/png') })
    if (blob === null) throw new Error('no picture')
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
  }, colour)
}

/** The journal has the focus again — and how many reads the page has made by then (a return reads at once, or not at all). */
const comeBack = (page: Page): Promise<number> =>
  page.evaluate(() => {
    window.dispatchEvent(new Event('focus'))
    return (window as unknown as { shotReads: number }).shotReads
  })

test('armed, the box takes the next new picture when the journal has the focus again — one, then off; Save keeps it', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await countReads(page)
  await openADay(page, 'Wait for a picture')
  await newCardButton(page, 'NOTE').click()
  await page.getByLabel('Note', { exact: true }).fill('یک نمودار، بی Ctrl+V')
  const press = page.locator('[data-wait-image]')
  const thumbs = page.locator('form img')

  await copyPicture(page, '#c0392b') // there before the arming: not new
  await press.click()
  await expect(press).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('dialog').getByText('Waiting for a picture —')).toBeVisible()
  expect(await comeBack(page), 'the arming read once, the return once more').toBe(2)
  await expect(press).toHaveAttribute('aria-pressed', 'true')
  await expect(thumbs).toHaveCount(0)

  await copyPicture(page, '#2e86c1') // a new picture
  await comeBack(page)
  await expect(thumbs).toHaveCount(1)
  await expect(press).toHaveAttribute('aria-pressed', 'false')
  expect(await comeBack(page), 'off: a return reads nothing').toBe(3)
  await expect(thumbs).toHaveCount(1)

  await page.getByRole('button', { name: 'Add Note' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.reload()
  await unfoldAll(page)
  await expect(page.locator('ol li img')).toHaveCount(1)
})

test('Esc disarms it and the card stays open; off, a return reads nothing', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await countReads(page)
  await openADay(page, 'Wait then Esc')
  await newCardButton(page, 'NOTE').click()
  const press = page.locator('[data-wait-image]')

  await press.click()
  await expect(press).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(press).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByRole('dialog'), 'the Esc was the box’s, not the card’s').toBeVisible()
  expect(await comeBack(page), 'only the arming read').toBe(1)
  await copyPicture(page, '#2e86c1')
  expect(await comeBack(page)).toBe(1)
  await expect(page.locator('form img')).toHaveCount(0)
})
