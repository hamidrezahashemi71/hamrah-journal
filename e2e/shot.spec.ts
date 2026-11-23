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

/**
 * **«از پنجره» — one frame of a window, cropped in the box** (SHOT-1 part A, D-1083). The browser's chooser cannot be
 * driven, so `getDisplayMedia` is a painted 400 × 300 canvas's own stream (`captureStream`), repainted until its track
 * ends. The rules — where it is drawn, the 3-s limit, the selection's mapping — are `windowShot.test.ts`'s.
 *
 * **What this cannot prove** (his hand tests, in the queue's BATCH 2 block): the browser's chooser itself; a covered
 * window captured whole; a minimised one (no frame, or a black one?); another monitor or DPI scaling; Chrome's sharing
 * bar gone at once.
 */
async function stubWindowCapture(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shot = window as unknown as { shotTracks: MediaStreamTrack[] }
    shot.shotTracks = []
    Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', {
      configurable: true,
      value: () => {
        const canvas = document.createElement('canvas')
        canvas.width = 400
        canvas.height = 300
        const context = canvas.getContext('2d')
        if (context === null) return Promise.reject(new Error('no canvas'))
        const paint = (): void => {
          context.fillStyle = '#2e86c1'
          context.fillRect(0, 0, 400, 300)
          context.fillStyle = '#c0392b'
          context.fillRect(0, 0, 200, 150)
        }
        paint()
        const stream = canvas.captureStream()
        const track = stream.getVideoTracks()[0]
        if (track === undefined) return Promise.reject(new Error('no track'))
        shot.shotTracks.push(track)
        // A canvas's stream sends a frame when it is painted: repaint until the journal stops the track.
        const timer = setInterval(() => {
          if (track.readyState === 'ended') clearInterval(timer)
          else paint()
        }, 50)
        return Promise.resolve(stream)
      },
    })
  })
}

/** Every track the stub handed out, by its state — "ended" is the journal's stop. */
const trackStates = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { shotTracks: MediaStreamTrack[] }).shotTracks.map((track) => track.readyState))

test('«From a window»: the wait disarmed, one frame and the capture stopped at once, the selection kept at its own size, saved', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await stubWindowCapture(page)
  await openADay(page, 'From a window')
  await newCardButton(page, 'NOTE').click()
  await page.getByLabel('Note', { exact: true }).fill('یک پنجره، یک قاب')
  const wait = page.locator('[data-wait-image]')
  await wait.click()
  await expect(wait).toHaveAttribute('aria-pressed', 'true')

  await page.locator('[data-window-shot]').click()
  await expect(wait, 'a press on «From a window» disarms the wait').toHaveAttribute('aria-pressed', 'false')
  const crop = page.locator('[data-crop-keep]')
  await expect(crop).toBeFocused()
  expect(await trackStates(page), 'one frame, and the capture stopped').toEqual(['ended'])

  const frame = crop.locator('canvas')
  await frame.scrollIntoViewIfNeeded()
  const box = await frame.boundingBox()
  if (box === null) throw new Error('the frame is not shown')
  await page.mouse.move(box.x + 40, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(box.x + 240, box.y + 180, { steps: 5 })
  await page.mouse.up()
  // The frame's own 400 × 300, shown at the box's width: the drag's 200 × 150 shown pixels, in the frame's (± the one outward pixel).
  const keeps = await crop.getAttribute('data-crop-keep')
  const [width, height] = (keeps ?? '').split('x').map(Number)
  expect(Math.abs((width ?? 0) - (200 * 400) / box.width), `kept ${String(keeps)}`).toBeLessThanOrEqual(1)
  expect(Math.abs((height ?? 0) - (150 * 300) / box.height), `kept ${String(keeps)}`).toBeLessThanOrEqual(1)

  await page.keyboard.press('Enter')
  await expect(crop).toHaveCount(0)
  await expect(page.locator('[data-window-shot]')).toBeFocused()
  const thumbs = page.locator('form img')
  await expect(thumbs).toHaveCount(1)
  await expect.poll(() => thumbs.evaluate((image: HTMLImageElement) => `${String(image.naturalWidth)}x${String(image.naturalHeight)}`), 'the kept picture is the selection, exactly').toBe(keeps)

  await page.getByRole('button', { name: 'Add Note' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await page.reload()
  await unfoldAll(page)
  await expect(page.locator('ol li img')).toHaveCount(1)
})

test('«From a window»: Esc drops the frame and the card stays open — the capture had stopped already', async ({ page }) => {
  await stubWindowCapture(page)
  await openADay(page, 'Window then Esc')
  await newCardButton(page, 'NOTE').click()

  await page.locator('[data-window-shot]').click()
  const crop = page.locator('[data-crop-keep]')
  await expect(crop).toBeFocused()
  expect(await trackStates(page)).toEqual(['ended'])
  await page.keyboard.press('Escape')
  await expect(crop).toHaveCount(0)
  await expect(page.getByRole('dialog'), 'the Esc was the crop’s, not the card’s').toBeVisible()
  await expect(page.locator('[data-window-shot]')).toBeFocused()
  await expect(page.locator('form img')).toHaveCount(0)
})
