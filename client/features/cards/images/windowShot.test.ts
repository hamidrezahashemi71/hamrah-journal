import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { LanguageContext } from '../../../app/locale/useWords.ts'
import buttonStyles from '../../../design/Button.module.css'
import { CropFrame } from './CropFrame.tsx'
import { WindowShotButton, type WindowShot } from './WindowShot.tsx'
import { captureHostOf, cropRectOf, FRAME_TIMEOUT_MS, pressAsks, takeOneFrame, WINDOW_CAPTURE, type FocusController, type WindowCaptureOptions } from './windowShot.ts'

/**
 * **«از پنجره»'s rules** (SHOT-1 part A, D-1083; no DOM layer here, D-034): drawn only on a secure top-level page with the
 * Screen Capture API, asking for a window with no sound; one frame, and **every track stopped whatever happens** — a
 * frame, a failed grab, no frame in 3 s — the chooser closed with no window told apart from a capture that failed; the
 * selection mapped into the frame's own pixels, clamped, outward to whole pixels, a click keeping the whole frame; and
 * the press and the crop as markup. The journey — a stream, a drag, Enter, Esc, a save — is `e2e/shot.spec.ts`'s.
 *
 * Red-proofs, against this file alone: `takeOneFrame`'s `finally` without its track loop — the frame's, the failed
 * grab's and the timeout's "every track stopped" failed; `cropRectOf` with no horizontal ratio — the scaled, the
 * clamped and the whole-pixel cases failed.
 */

/** A stream whose tracks count their stops. */
function streamOf(count: number): { getTracks: () => { stop: () => void }[]; stopped: () => number } {
  let stopped = 0
  const tracks = Array.from({ length: count }, () => {
    let ended = false
    return {
      stop: (): void => {
        if (ended) return
        ended = true
        stopped += 1
      },
    }
  })
  return { getTracks: () => tracks, stopped: () => stopped }
}

interface Page {
  top: unknown
  isSecureContext: boolean
  navigator: { mediaDevices?: { getDisplayMedia?: (options: WindowCaptureOptions) => Promise<MediaStream> } }
  CaptureController?: new () => FocusController
}

/** A browser's `CaptureController` that writes what happens, in order, into `log` — and may refuse the early call. */
function controllerClass(log: string[], refusesEarly: boolean): new () => FocusController {
  return class {
    setFocusBehavior(behavior: 'no-focus-change'): void {
      if (refusesEarly && !log.includes('request')) {
        log.push('refused')
        throw new DOMException('not yet', 'InvalidStateError')
      }
      log.push(behavior)
    }
  }
}

function pageWith(devices: Page['navigator']['mediaDevices'] | undefined, secure = true): Page {
  const page: Page = { top: null, isSecureContext: secure, navigator: devices === undefined ? {} : { mediaDevices: devices } }
  page.top = page
  return page
}

afterEach(() => { vi.useRealTimers() })

describe('where «از پنجره» is drawn', () => {
  it('a secure top-level page with the API has a host — and it asks for a window, with no sound, never this tab', async () => {
    const stream = {} as MediaStream
    const devices = { getDisplayMedia: vi.fn<(options: WindowCaptureOptions) => Promise<MediaStream>>(() => Promise.resolve(stream)) }
    const host = captureHostOf(pageWith(devices))
    expect(host).not.toBeNull()
    expect(await host?.getDisplayMedia(WINDOW_CAPTURE)).toBe(stream)
    expect(devices.getDisplayMedia).toHaveBeenCalledWith({ video: { displaySurface: 'window' }, audio: false, selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude' })
    expect(devices.getDisplayMedia.mock.contexts[0], 'called on mediaDevices itself').toBe(devices)
  })

  it('he stays in the journal: the chosen window is not brought to the front — said before the request, its controller passed', async () => {
    const log: string[] = []
    const devices = {
      getDisplayMedia: vi.fn<(options: WindowCaptureOptions) => Promise<MediaStream>>(() => {
        log.push('request')
        return Promise.resolve({} as MediaStream)
      }),
    }
    const page = pageWith(devices)
    page.CaptureController = controllerClass(log, false)
    await captureHostOf(page)?.getDisplayMedia(WINDOW_CAPTURE)
    expect(log).toEqual(['no-focus-change', 'request'])
    expect(devices.getDisplayMedia.mock.calls[0]?.[0]).toMatchObject({ ...WINDOW_CAPTURE, controller: expect.any(Object) as unknown })
  })

  it('a browser that takes the choice only after the request is told right after it resolves', async () => {
    const log: string[] = []
    const page = pageWith({
      getDisplayMedia: () => {
        log.push('request')
        return Promise.resolve({} as MediaStream)
      },
    })
    page.CaptureController = controllerClass(log, true)
    await captureHostOf(page)?.getDisplayMedia(WINDOW_CAPTURE)
    expect(log).toEqual(['refused', 'request', 'no-focus-change'])
  })

  it('a framed page — the simulator’s journal — has none', () => {
    const page = pageWith({ getDisplayMedia: () => Promise.resolve({} as MediaStream) })
    page.top = {}
    expect(captureHostOf(page)).toBeNull()
  })

  it('a page that is not secure — the phone over plain http — has none', () => {
    expect(captureHostOf(pageWith({ getDisplayMedia: () => Promise.resolve({} as MediaStream) }, false))).toBeNull()
  })

  it('a browser without the API has none', () => {
    expect(captureHostOf(pageWith(undefined))).toBeNull()
    expect(captureHostOf(pageWith({}))).toBeNull()
  })
})

describe('one frame, and no stream outlives the press', () => {
  it('a frame taken: the frame — every track stopped, the timer cleared', async () => {
    vi.useFakeTimers()
    const stream = streamOf(2)
    const shot = await takeOneFrame(() => Promise.resolve(stream), () => Promise.resolve('the frame'))
    expect(shot).toEqual({ state: 'frame', frame: 'the frame' })
    expect(stream.stopped(), 'every track stopped').toBe(2)
    expect(vi.getTimerCount(), 'no timer left behind').toBe(0)
  })

  it('the chooser closed with no window: noWindow, and nothing is grabbed', async () => {
    const grab = vi.fn(() => Promise.resolve('never'))
    const shot = await takeOneFrame(() => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')), grab)
    expect(shot).toEqual({ state: 'noWindow' })
    expect(grab).not.toHaveBeenCalled()
  })

  it('any other refusal of the request is a capture that failed, not a choice of his', async () => {
    expect(await takeOneFrame(() => Promise.reject(new DOMException('no source', 'NotReadableError')), () => Promise.resolve(1))).toEqual({ state: 'captureFailed' })
    expect(await takeOneFrame(() => Promise.reject(new Error('odd')), () => Promise.resolve(1))).toEqual({ state: 'captureFailed' })
  })

  it('a grab that fails: captureFailed — every track stopped', async () => {
    const stream = streamOf(1)
    const shot = await takeOneFrame(() => Promise.resolve(stream), () => Promise.reject(new Error('no picture')))
    expect(shot).toEqual({ state: 'captureFailed' })
    expect(stream.stopped(), 'every track stopped').toBe(1)
  })

  it('no frame within 3 s (a minimised window): captureFailed — every track stopped, the grab told; a late frame is ignored', async () => {
    vi.useFakeTimers()
    const stream = streamOf(1)
    let told: AbortSignal | undefined
    let late: ((frame: string) => void) | undefined
    const shot = takeOneFrame(() => Promise.resolve(stream), (_stream, signal) => {
      told = signal
      return new Promise<string>((resolve) => { late = resolve })
    })
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(FRAME_TIMEOUT_MS - 1)
    expect(stream.stopped(), 'still waiting').toBe(0)
    expect(told?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await shot).toEqual({ state: 'captureFailed' })
    expect(stream.stopped(), 'every track stopped').toBe(1)
    expect(told?.aborted, 'the grab is told to let its video go').toBe(true)
    late?.('too late')
    expect(await shot).toEqual({ state: 'captureFailed' })
  })
})

describe('what Enter keeps, in the frame’s own pixels', () => {
  const SAME = { width: 400, height: 300 }

  it('a frame shown at its own size keeps the drag as drawn', () => {
    expect(cropRectOf({ from: { x: 40, y: 30 }, to: { x: 240, y: 180 } }, SAME, SAME)).toEqual({ x: 40, y: 30, width: 200, height: 150 })
  })

  it('a window larger than it is shown (2560 × 1440 in a 400-px box) keeps the part at its own pixels', () => {
    const shown = { width: 400, height: 225 }
    const frame = { width: 2560, height: 1440 }
    expect(cropRectOf({ from: { x: 100, y: 50 }, to: { x: 300, y: 150 } }, shown, frame)).toEqual({ x: 640, y: 320, width: 1280, height: 640 })
  })

  it('a drag in any direction is the same selection', () => {
    const shown = { width: 400, height: 225 }
    const frame = { width: 2560, height: 1440 }
    const down = cropRectOf({ from: { x: 100, y: 50 }, to: { x: 300, y: 150 } }, shown, frame)
    expect(cropRectOf({ from: { x: 300, y: 150 }, to: { x: 100, y: 50 } }, shown, frame)).toEqual(down)
    expect(cropRectOf({ from: { x: 300, y: 50 }, to: { x: 100, y: 150 } }, shown, frame)).toEqual(down)
  })

  it('a drag past the frame’s edges stops at them', () => {
    const frame = { width: 800, height: 600 }
    expect(cropRectOf({ from: { x: -20, y: -10 }, to: { x: 500, y: 400 } }, SAME, frame)).toEqual({ x: 0, y: 0, width: 800, height: 600 })
    expect(cropRectOf({ from: { x: 350, y: 250 }, to: { x: 450, y: 350 } }, SAME, frame)).toEqual({ x: 700, y: 500, width: 100, height: 100 })
  })

  it('no drag, or one under 8 px on a side — a click — keeps the whole frame; 8 px is a selection', () => {
    const whole = { x: 0, y: 0, width: 400, height: 300 }
    expect(cropRectOf(null, SAME, SAME)).toEqual(whole)
    expect(cropRectOf({ from: { x: 10, y: 10 }, to: { x: 10, y: 10 } }, SAME, SAME)).toEqual(whole)
    expect(cropRectOf({ from: { x: 10, y: 10 }, to: { x: 17, y: 200 } }, SAME, SAME)).toEqual(whole)
    expect(cropRectOf({ from: { x: 10, y: 10 }, to: { x: 18, y: 18 } }, SAME, SAME)).toEqual({ x: 10, y: 10, width: 8, height: 8 })
  })

  it('outward to whole pixels, never past the frame', () => {
    const kept = cropRectOf({ from: { x: 10.4, y: 10.4 }, to: { x: 20.6, y: 299.9 } }, SAME, { width: 1000, height: 750 })
    expect(kept).toEqual({ x: 26, y: 26, width: 26, height: 724 })
    for (const value of Object.values(kept)) expect(Number.isInteger(value)).toBe(true)
  })
})

describe('the press', () => {
  it('asks the browser from off, and over a frame on show — never while it is asking', () => {
    expect(pressAsks({ phase: 'off' })).toBe(true)
    expect(pressAsks({ phase: 'cropping', frame: 'shown' })).toBe(true)
    expect(pressAsks({ phase: 'asking' })).toBe(false)
  })

  const shotWith = (host: WindowShot['host']): WindowShot => ({ host, frame: null, press: () => undefined, keep: () => undefined, drop: () => undefined, anchor: { current: null } })
  const press = (host: WindowShot['host'], language: 'en' | 'fa' = 'en'): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(WindowShotButton, { shot: shotWith(host) })))
  const HOST = { getDisplayMedia: () => Promise.resolve({} as MediaStream) }

  it('is a secondary small press, named in words, the pack’s icon before them', () => {
    const markup = press(HOST)
    expect(markup).toContain('From a window')
    expect(markup).toContain('data-window-shot')
    expect(markup).toContain(buttonStyles.secondary)
    expect(markup).toContain(buttonStyles.sm)
    expect(markup, 'the pack’s mousePointerClick, before the words').toMatch(/<svg[^>]*aria-hidden="true"[^>]*>.*M9\.037 9\.69.*<\/svg>From a window/)
    expect(press(HOST, 'fa')).toContain('از پنجره')
  })

  it('is not drawn where the page cannot capture a window', () => {
    expect(press(null)).toBe('')
  })
})

describe('the crop', () => {
  const frame = { width: 400, height: 300 } as HTMLCanvasElement
  const crop = (language: 'en' | 'fa' = 'en'): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(CropFrame, { frame, onKeep: () => undefined, onDrop: () => undefined })))

  it('is the frame at its own pixels, left to right, one hint line — and no buttons', () => {
    const markup = crop()
    expect(markup).toContain('dir="ltr"')
    expect(markup).toContain('role="group"')
    expect(markup).toContain('width="400"')
    expect(markup).toContain('height="300"')
    expect(markup).toContain('Drag over the part to keep')
    expect(markup).toContain('data-crop-keep="400x300"')
    expect(markup).not.toContain('<button')
    expect(crop('fa')).toContain('تصویر پنجره')
  })
})
