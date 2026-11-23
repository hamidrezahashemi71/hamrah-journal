import type { Rect } from './windowShot.ts'

/**
 * **The DOM's half of «از پنجره»** (SHOT-1 part A, D-1083; the rules are `windowShot.ts`'s): one frame of the chosen
 * window's stream into a canvas, through a `<video>` that never joins the page; and the kept part as a PNG `File`, the
 * shape a paste hands over, so the strip, the size rule and the refusals cannot differ. No unit drives a real capture
 * (no DOM layer, D-034): `e2e/shot.spec.ts` gives it a canvas's own stream in place of a window's.
 */

/**
 * **The first frame the stream gives**, drawn at the window's own size. Waits for `loadeddata` — the first frame
 * decoded — and gives up when `signal` says the time is up (`takeOneFrame`'s 3 s). Either way the video lets the
 * stream go; stopping its tracks is `takeOneFrame`'s, in its `finally`.
 */
export async function grabFrame(stream: MediaStream, signal: AbortSignal): Promise<HTMLCanvasElement> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  try {
    await new Promise<void>((resolve, reject) => {
      const stop = new AbortController()
      const settle = (outcome: () => void): void => {
        stop.abort()
        outcome()
      }
      video.addEventListener('loadeddata', () => { settle(resolve) }, { once: true, signal: stop.signal })
      video.addEventListener('error', () => { settle(() => { reject(new Error('the window gave no picture')) }) }, { once: true, signal: stop.signal })
      signal.addEventListener('abort', () => { settle(() => { reject(new Error('no frame in time')) }) }, { once: true, signal: stop.signal })
      video.srcObject = stream
      // Playing (muted, so always allowed) is what has some browsers decode the first frame at all.
      void video.play().catch(() => undefined)
    })
    if (video.videoWidth === 0 || video.videoHeight === 0) throw new Error('the window gave an empty picture')
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('no canvas to draw on')
    context.drawImage(video, 0, 0)
    return canvas
  } finally {
    video.pause()
    video.srcObject = null
  }
}

/** **The part Enter keeps**, at the frame's own pixels, as a PNG file — what a pasted screenshot is. */
export async function pngOf(frame: HTMLCanvasElement, rect: Rect): Promise<File> {
  const canvas = document.createElement('canvas')
  canvas.width = rect.width
  canvas.height = rect.height
  const context = canvas.getContext('2d')
  if (context === null) throw new Error('no canvas to draw on')
  context.drawImage(frame, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height)
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob(resolve, 'image/png') })
  if (blob === null) throw new Error('the picture could not be written')
  return new File([blob], 'window.png', { type: 'image/png' })
}
