import { expect, test, type Page } from '@playwright/test'

import { accountByApi } from './account-api.ts'
import { openSettings } from './helpers.ts'

/**
 * **The tag form's emoji box** (UX-11 item 21, D-1071), against the real page: a press on «ایموجی (اختیاری)» opens a box
 * of the journal's own emoji under it — a search by English name, «بدون ایموجی», the grid — in the add row and the
 * pencil's edit row; a press fills the field and hands the focus back; Esc and a press outside change nothing, and the
 * box's Esc is never the edit row's cancel; Enter takes the first match and never saves the form. No request leaves the
 * journal. Moved out of `tags-and-filter.spec.ts` by the review (CLAUDE.md rule 11's ~250 lines).
 */
const NO_RULES = { risk_pct_max_bp: null, rr_min_hundredths: null }

async function tag(page: Page, accountId: string, name: string): Promise<void> {
  const response = await page.request.post(`/api/accounts/${accountId}/tags`, { data: { name, colour: 'jade', emoji: null } })
  expect(response.status(), await response.text()).toBe(201)
}

test('the emoji box: a press opens it, a search by name, a press fills the field and gives the focus back; Esc, Enter, «No emoji», a press outside — and nothing leaves the journal (UX-11 item 21)', async ({ page }) => {
  const accountId = await accountByApi(page, 'Tag emoji', NO_RULES)
  await tag(page, accountId, 'kept')
  const outside: string[] = []
  page.on('request', (request) => { if (!['127.0.0.1', 'localhost'].includes(new URL(request.url()).hostname)) outside.push(request.url()) })
  await openSettings(page, 'journal', accountId)
  const section = page.locator('[data-settings="tags"]')
  const add = section.locator('[data-tag-add]')
  const field = add.locator('[data-tag-emoji]')
  const box = add.locator('[data-emoji-box]')
  await add.locator('[data-tag-name]').fill('bulls')

  await field.click()
  await expect(box).toBeVisible()
  await expect(field).toHaveAttribute('aria-expanded', 'true')
  await box.locator('[data-emoji-search]').fill('bull')
  await expect(box.locator('[data-emoji]')).toHaveCount(2)
  await box.getByRole('button', { name: 'ox', exact: true }).click()
  await expect(box).toHaveCount(0)
  await expect(field).toHaveValue('🐂')
  await expect(field).toBeFocused()
  await expect(box, 'the focus coming back does not open it again').toHaveCount(0)

  // Esc closes it and changes nothing; the focus is the field's again.
  await field.click()
  await box.locator('[data-emoji-search]').fill('news')
  await page.keyboard.press('Escape')
  await expect(box).toHaveCount(0)
  await expect(field).toHaveValue('🐂')
  await expect(field).toBeFocused()

  // Enter in the search takes the first match — and never saves the tag form under it.
  await field.click()
  await box.locator('[data-emoji-search]').fill('news')
  await page.keyboard.press('Enter')
  await expect(field).toHaveValue('📰')
  await expect(section.locator('[data-tag-row="bulls"]')).toHaveCount(0)

  // «No emoji» empties the field; a press outside closes the box.
  await field.click()
  await box.getByRole('button', { name: 'No emoji', exact: true }).click()
  await expect(field).toHaveValue('')
  await field.click()
  await expect(box).toBeVisible()
  await page.locator('body').click({ position: { x: 1, y: 1 } })
  await expect(box).toHaveCount(0)

  // In the pencil's edit row too — and the box's Esc is the box's: the edit stays open until a second Esc.
  await section.locator('[data-tag-row="kept"] [data-tag-rename]').click()
  const edit = section.locator('[data-tag-edit]')
  await edit.locator('[data-tag-emoji]').click()
  await expect(edit.locator('[data-emoji-box]')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(edit.locator('[data-emoji-box]')).toHaveCount(0)
  await expect(edit).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(edit).toHaveCount(0)

  expect(outside, "the emoji are the journal's own: no request leaves it").toEqual([])
})
