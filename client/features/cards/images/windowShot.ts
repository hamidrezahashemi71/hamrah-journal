/**
 * **«از پنجره» — one frame of a window he chooses, cropped in the image box** (SHOT-1 part A, his ruling 2026-11-20 13:17,
 * D-1083). One press: the browser's own chooser lists the open windows; he picks one; the journal takes ONE frame and
 * stops the capture at once; the frame shows in the box with a crop (Enter keeps, Esc drops); the kept part goes down the
 * paste's own path. These are the rules, pure; `frame.ts` is the DOM's half, `WindowShot.tsx` wires them to the page.
 *
 * - **Feature-detected, never assumed**: the Screen Capture API, a secure page, and a top-level one (as `plan-pin/pip.ts`)
 *   — the simulator's journal runs framed (SIM-3), the phone reaches the journal over plain http. Else no button.
 * - **He stays in the journal**: the chosen window is not brought to the front (`FocusController`, where the browser has it).
 * - **No stream outlives the press**: every track is stopped in `finally` — a frame taken, a grab that failed, or no
 *   frame within 3 s (a minimised window gives none).
 * - **Nothing is recorded but the one frame.**
 */

/**
 * What the browser is asked for: a window, no sound, never this journal's own tab, no switching to another source
 * mid-share. TypeScript 5.9's DOM library names only `video` and `audio`, so the two newer members are this narrow
 * shape's — `pip.ts`'s way with an API the library does not describe.
 */
export interface WindowCaptureOptions extends DisplayMediaStreamOptions {
  readonly selfBrowserSurface: 'exclude'
  readonly surfaceSwitching: 'exclude'
  readonly controller?: FocusController
}

/**
 * **He stays in the journal.** A browser brings the window it starts to capture to the front by default — the very
 * switch SHOT-1 exists to remove. Chrome's Conditional Focus says no: `CaptureController.setFocusBehavior` before the
 * request, or once, right after it resolves (MDN: "multiple times before the getDisplayMedia() call, or once
 * immediately after its Promise resolves"). Not in TS 5.9's DOM library — this is the one call used.
 */
export interface FocusController {
  setFocusBehavior(behavior: 'no-focus-change'): void
}

export const WINDOW_CAPTURE: WindowCaptureOptions = {
  video: { displaySurface: 'window' },
  audio: false,
  selfBrowserSurface: 'exclude',
  surfaceSwitching: 'exclude',
}

export interface CaptureHost {
  getDisplayMedia(options: WindowCaptureOptions): Promise<MediaStream>
}

type Ask = (options: WindowCaptureOptions) => Promise<MediaStream>

interface CaptureView {
  readonly top: unknown
  readonly isSecureContext: boolean
  readonly navigator: { readonly mediaDevices?: { readonly getDisplayMedia?: Ask } }
  /** Chrome's and Edge's; absent elsewhere, where the capture keeps the browser's own focus. */
  readonly CaptureController?: new () => FocusController
}

export function captureHostOf(view: CaptureView): CaptureHost | null {
  if (view.top !== view || !view.isSecureContext) return null
  const devices = view.navigator.mediaDevices
  const ask = devices?.getDisplayMedia
  if (devices === undefined || typeof ask !== 'function') return null
  const Controller = view.CaptureController
  return {
    getDisplayMedia: async (options) => {
      if (Controller === undefined) return ask.call(devices, options)
      const controller = new Controller()
      const early = keepFocusHere(controller)
      const stream = await ask.call(devices, { ...options, controller })
      // A browser that takes the choice only after the request: now, in the same turn the promise resolved in.
      if (!early) keepFocusHere(controller)
      return stream
    },
  }
}

/** True when the browser took it; a refusal (too early here, or a monitor's frame) leaves its own focus behaviour. */
function keepFocusHere(controller: FocusController): boolean {
  try {
    controller.setFocusBehavior('no-focus-change')
    return true
  } catch {
    return false
  }
}

/** How long a chosen window has to give its first frame. A minimised one never does. */
export const FRAME_TIMEOUT_MS = 3_000

/** The part of a `MediaStream` this needs: its tracks, to stop every one. */
export interface FrameStream {
  getTracks(): readonly { stop(): void }[]
}

export type OneFrame<F> =
  | { readonly state: 'frame'; readonly frame: F }
  /** The chooser closed with no window chosen (the browser's `NotAllowedError`, also the system's no). */
  | { readonly state: 'noWindow' }
  /** A window was chosen and no picture came: no frame in time, or the grab failed. */
  | { readonly state: 'captureFailed' }

/**
 * **One frame, then the capture stopped — whatever happens.** `request` opens the browser's chooser (no time limit: he
 * may take his time); `grab` reads one frame of the stream it granted, within `timeoutMs`, and is told by its signal
 * when that time is up so it can let its `<video>` go. A frame that arrives after the time is ignored — the race is
 * settled and the tracks are already stopped.
 */
export async function takeOneFrame<S extends FrameStream, F>(
  request: () => Promise<S>,
  grab: (stream: S, signal: AbortSignal) => Promise<F>,
  timeoutMs: number = FRAME_TIMEOUT_MS,
): Promise<OneFrame<F>> {
  let stream: S
  try {
    stream = await request()
  } catch (cause: unknown) {
    return cause instanceof DOMException && cause.name === 'NotAllowedError' ? { state: 'noWindow' } : { state: 'captureFailed' }
  }
  const late = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeUp = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        late.abort()
        reject(new Error('no frame in time'))
      }, timeoutMs)
    })
    return { state: 'frame', frame: await Promise.race([grab(stream, late.signal), timeUp]) }
  } catch {
    return { state: 'captureFailed' }
  } finally {
    clearTimeout(timer)
    for (const track of stream.getTracks()) track.stop()
  }
}

export interface Point {
  readonly x: number
  readonly y: number
}
export interface Size {
  readonly width: number
  readonly height: number
}
export interface Rect extends Point, Size {}

/** A drag in the shown frame's own pixels: where the pointer went down, and where it is. */
export interface Drag {
  readonly from: Point
  readonly to: Point
}

/** A drag shorter than this on either side is a click, not a selection: Enter then keeps the whole frame. */
export const MIN_DRAG_PX = 8

const clamp = (value: number, max: number): number => Math.min(Math.max(value, 0), max)

/** The selection as drawn: the drag in any direction, clamped to the shown frame — or null, under 8 px on a side. */
export function selectionOf(drag: Drag | null, shown: Size): Rect | null {
  if (drag === null) return null
  const left = clamp(Math.min(drag.from.x, drag.to.x), shown.width)
  const right = clamp(Math.max(drag.from.x, drag.to.x), shown.width)
  const top = clamp(Math.min(drag.from.y, drag.to.y), shown.height)
  const bottom = clamp(Math.max(drag.from.y, drag.to.y), shown.height)
  if (right - left < MIN_DRAG_PX || bottom - top < MIN_DRAG_PX) return null
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * **What Enter keeps, in the frame's own pixels.** The frame is shown scaled to the box (a 2560-px window in a 450-px
 * box; a high-DPI window larger than it looks), so the selection is mapped by the two ratios, outward to whole pixels,
 * and clamped to the frame. No selection — no drag, or one under 8 px — keeps the whole frame.
 */
export function cropRectOf(drag: Drag | null, shown: Size, frame: Size): Rect {
  const selection = shown.width > 0 && shown.height > 0 ? selectionOf(drag, shown) : null
  if (selection === null) return { x: 0, y: 0, width: frame.width, height: frame.height }
  const across = frame.width / shown.width
  const down = frame.height / shown.height
  const x = Math.floor(selection.x * across)
  const y = Math.floor(selection.y * down)
  const right = Math.min(frame.width, Math.ceil((selection.x + selection.width) * across))
  const bottom = Math.min(frame.height, Math.ceil((selection.y + selection.height) * down))
  return { x, y, width: right - x, height: bottom - y }
}

/** The press's life: off; the browser asked (its chooser, then the one frame); a frame on show in the crop. */
export type ShotState<F> =
  | { readonly phase: 'off' }
  | { readonly phase: 'asking' }
  | { readonly phase: 'cropping'; readonly frame: F }

/** A press asks the browser again — from off, or over a frame on show, which the new one replaces — never while it asks. */
export const pressAsks = (state: ShotState<unknown>): boolean => state.phase !== 'asking'
