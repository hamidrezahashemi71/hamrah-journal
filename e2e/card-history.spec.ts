import { expect, test } from '@playwright/test'

import { GIF_BASE64, openADay, pasteImage, PNG_BASE64, unfoldAll } from './helpers.ts'
import { newCardButton } from './kind-row.ts'

/**
 * **A card's edit history, against the real server and the real form** (FIELD-1E, D-604, D-606): a new card saved with
 * two pasted screenshots is one save — no history is drawn; an edit that changes its text and pastes a third is one
 * line, by hand, with the field's own label, long text cut at 120 characters with the whole in its tooltip, and the
 * added image's thumbnail. Collapsed until pressed, and a press on it never opens the card's form.
 */
const LONG = `Asia range held all session; ${'waiting for the London sweep before any entry, '.repeat(4)}then long.`

test('one save is one line: none for a new card with its screenshots, one for an edit — collapsed, by hand, cut at 120', async ({ page }) => {
  await openADay(page, 'History')

  await newCardButton(page, 'ANALYSIS').click()
  await page.getByLabel('Entry').fill('Asia range')
  await pasteImage(page, PNG_BASE64, 'image/png', 'one.png')
  await pasteImage(page, GIF_BASE64, 'image/gif', 'two.gif')
  await expect(page.locator('form img')).toHaveCount(2)
  await page.getByRole('button', { name: 'Add Analysis' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await unfoldAll(page)
  await expect(page.locator('ol li img')).toHaveCount(2)
  // Revision 0 holds the card and both screenshots: nothing new on the card.
  await expect(page.locator('[data-card-history]')).toHaveCount(0)

  await page.getByRole('button', { name: 'Edit' }).first().click()
  await page.getByLabel('Entry').fill(LONG)
  await pasteImage(page, PNG_BASE64, 'image/png', 'three.png')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  const history = page.locator('[data-card-history]')
  await expect(history.locator('summary')).toHaveText('Edit history (1)')
  await expect(history).not.toHaveAttribute('open')
  await expect(history.locator('[data-revision]')).toHaveCount(0)

  await history.locator('summary').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const line = history.locator('[data-revision="1"]')
  await expect(line.locator('[data-actor-badge="owner"]')).toHaveText('By hand')
  const body = line.locator('[data-change="body"]')
  await expect(body).toContainText('Entry')
  await expect(body).toContainText('Asia range')
  const cutSide = body.locator('bdi[title]')
  await expect(cutSide).toHaveAttribute('title', LONG)
  expect(((await cutSide.textContent()) ?? '').endsWith('…')).toBe(true)
  expect(Array.from((await cutSide.textContent()) ?? '')).toHaveLength(121)
  await expect(line.locator('[data-image-line="added"]')).toHaveCount(1)
  await expect(line.locator('[data-image-line="added"] img')).toBeVisible()
  await expect(line.locator('[data-image-line="added"]')).toContainText('three.png')
})
