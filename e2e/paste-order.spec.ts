import { expect, test, type Page } from '@playwright/test'

import { dialogClosed, GIF_BASE64, openADay, pasteImage, PNG_BASE64, storedImagesOfFirstCard } from './helpers.ts'

/**
 * **Two screenshots pasted back to back are stored in the order they were pasted** — and a save
 * pressed before a paste has finished decoding still carries it. 11e, D-137.
 *
 * Both cases are one defect with two faces. A paste used to join the strip only when its own
 * thumbnail pass resolved, so the strip's order was *completion* order: a large chart pasted first
 * and a small one second went in, uploaded and stored second-first. And a save arriving before the
 * pass resolved read a strip the paste was not in yet, so the card saved without it and the late
 * result landed on a closed dialog.
 *
 * **The inputs are chosen to make the race certain, not likely.** In the 11d run it fired on two 1×1
 * images whose decode times differ by noise. Here the first paste is a 4000×3000 PNG built in the page
 * (a decode and a 400px WebP encode of twelve million pixels) and the second a 1×1 GIF, dispatched in
 * **one** synchronous `evaluate` — so nothing between the two pastes can yield to the first one's
 * decode. A design that orders by completion loses this every time; one that orders by arrival cannot.
 */

/** Paste a large generated PNG, then — with no await between — the given follow-ups. */
async function pasteLargeThen(page: Page, then: 'paste-gif' | 'save-chord'): Promise<void> {
  await page.evaluate(
    async ([gifBase64, next]) => {
      const canvas = document.createElement('canvas')
      canvas.width = 4000
      canvas.height = 3000
      const context = canvas.getContext('2d')
      if (context === null) throw new Error('no 2d context to build the large screenshot')
      // Stripes rather than a flat fill, so the PNG is a real decode and not a trivially small file.
      for (let x = 0; x < canvas.width; x += 16) {
        context.fillStyle = x % 32 === 0 ? '#1d2733' : '#e0b25a'
        context.fillRect(x, 0, 8, canvas.height)
      }
      const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/png') })
      if (blob === null) throw new Error('the large screenshot could not be encoded')

      const textarea = document.querySelector('textarea')
      if (textarea === null) throw new Error('no card form is open')
      const paste = (file: File): void => {
        const transfer = new DataTransfer()
        transfer.items.add(file)
        textarea.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true }))
      }

      paste(new File([blob], 'large-first.png', { type: 'image/png' }))

      if (next === 'paste-gif') {
        const bytes = Uint8Array.from(atob(gifBase64 ?? ''), (character) => character.charCodeAt(0))
        paste(new File([bytes], 'small-second.gif', { type: 'image/gif' }))
      } else {
        textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }))
      }
    },
    [GIF_BASE64, then] as const,
  )
}

test('two screenshots pasted back to back are stored in paste order', async ({ page }) => {
  await openADay(page, 'Paste order')
  await page.getByRole('button', { name: '#analysis' }).click()
  await page.getByLabel('Entry').fill('Asia range, then the sweep')

  await pasteLargeThen(page, 'paste-gif')

  // The strip first: what he sees before saving is the order he pasted in.
  const staged = page.locator('form img')
  await expect(staged).toHaveCount(2)
  await expect(staged.first(), 'the large paste is first in the strip').toHaveAttribute('style', /4000 \/ 3000/)

  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await dialogClosed(page)
  await expect(page.locator('ol li img')).toHaveCount(2)

  const stored = await storedImagesOfFirstCard(page)
  expect(stored.map((image) => image.original_name), 'stored in paste order').toEqual([
    'large-first.png',
    'small-second.gif',
  ])
})

/**
 * **A paste while the save is uploading is refused out loud, not shown and then dropped.**
 *
 * `data-integrity-reviewer`, 11e: the save takes its list once, and a screenshot pasted during the upload
 * joined the strip, was not in that list, and vanished with the dialog. The upload is held open with a
 * route so the paste lands inside it for certain, rather than when the timing happens to allow.
 */
test('a screenshot pasted while the card is uploading is refused with a notice, and the strip stays what is saved', async ({ page }) => {
  await openADay(page, 'Paste while saving')
  await page.getByRole('button', { name: '#analysis' }).click()
  await page.getByLabel('Entry').fill('one chart, then one too late')
  await pasteImage(page, PNG_BASE64, 'image/png', 'on-time.png')
  await expect(page.locator('form img')).toHaveCount(1)

  let reachedUpload!: () => void
  const uploading = new Promise<void>((resolve) => { reachedUpload = resolve })
  let releaseUpload!: () => void
  const released = new Promise<void>((resolve) => { releaseUpload = resolve })
  await page.route('**/api/cards/*/images', async (route) => {
    reachedUpload()
    await released
    await route.continue()
  })

  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await uploading

  await pasteImage(page, GIF_BASE64, 'image/gif', 'too-late.gif')
  await expect(page.getByText('The card is saving, so that screenshot was not added.')).toBeVisible()
  await expect(page.locator('form img'), 'the strip still shows only what is being saved').toHaveCount(1)

  releaseUpload()
  await dialogClosed(page)
  const stored = await storedImagesOfFirstCard(page)
  expect(stored.map((image) => image.original_name)).toEqual(['on-time.png'])
})

test('a save pressed while a screenshot is still decoding saves it too', async ({ page }) => {
  await openADay(page, 'Save while decoding')
  await page.getByRole('button', { name: '#analysis' }).click()
  await page.getByLabel('Entry').fill('saved the moment it was pasted')

  await pasteLargeThen(page, 'save-chord')

  await dialogClosed(page)
  const stored = await storedImagesOfFirstCard(page)
  expect(stored.map((image) => image.original_name), 'the screenshot pasted before the save').toEqual([
    'large-first.png',
  ])
})
