import { useCallback, useEffect, useRef, useState } from 'react'

import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import {
  fill,
  markUploaded as markUploadedIn,
  moveBy,
  removeAt,
  reserve,
  stageExisting,
  type StagedImage,
} from './staged.ts'
import { measureAndThumbnail } from './thumbnail.ts'

/**
 * The staging model plus the two impure things it needs: object URLs for previews, and the
 * thumbnail pass.
 *
 * Everything about *ordering* lives in `staged.ts` and is tested without a DOM. What is left here
 * is lifecycle — which is exactly the part that leaks if it is spread across a component.
 */

let nextKey = 0

export interface StagedImages {
  staged: StagedImage[]
  /** False when refused because a save holds the strip — the caller says so; the file is not kept. */
  add: (files: readonly File[]) => boolean
  /** Remove and move do nothing while a save holds the strip, so what is shown is what is saved. */
  remove: (index: number) => void
  move: (index: number, delta: number) => void
  /** Record that a pending file is now a stored image, so a retry will not send it twice. */
  markUploaded: (key: string, image: CardImage) => void
  /**
   * **The list to save from**: once every paste has finished measuring, the list as it is then.
   *
   * A save used to read the list from its render, and a screenshot pasted a moment before `Ctrl+Enter`
   * was not in it yet — the card saved without it and the late result landed on a closed dialog (D-137).
   *
   * **It also holds the strip still until `release`.** Otherwise a paste during the upload joined a list
   * the save had already taken, and was lost when the dialog closed (`data-integrity-reviewer`, 11e).
   */
  settled: () => Promise<StagedImage[]>
  /** The save is over, succeeded or failed: the strip takes changes again. */
  release: () => void
}

export function useStagedImages(existing: readonly CardImage[]): StagedImages {
  // Lazy init: the existing images are known at mount and never re-seeded from props. Re-seeding
  // would throw away pasted-but-unsaved files the moment the day refetched underneath the dialog.
  const [staged, setStaged] = useState<StagedImage[]>(() => stageExisting(existing))

  /**
   * **The list, current the instant it changes** — the state above is the same list as of the last
   * render. `settled` resolves between renders, and a save that read the state there would read a list
   * the last measurement had not reached yet: the defect this hook was changed to remove, one tick later.
   * So every change goes through `change`, which writes here first and hands React the result.
   */
  const latest = useRef(staged)
  const change = useCallback((next: (current: StagedImage[]) => StagedImage[]) => {
    latest.current = next(latest.current)
    setStaged(latest.current)
  }, [])

  /** The measurements still running, so `settled` knows what to wait for. */
  const measuring = useRef(new Set<Promise<void>>())
  /** A save has taken the list: from `settled` until `release`, the strip refuses changes. */
  const held = useRef(false)

  /**
   * Every object URL this hook has created, so unmount can revoke them.
   *
   * A ref rather than state because nothing renders from it, and because the cleanup must see the
   * final set — reading `staged` in an unmount effect would close over whatever it was when the
   * effect last ran (`rerender-use-ref-transient-values`).
   */
  const urls = useRef<string[]>([])

  useEffect(
    () => () => {
      for (const url of urls.current) URL.revokeObjectURL(url)
      urls.current = []
    },
    [],
  )

  const add = useCallback((files: readonly File[]): boolean => {
    if (held.current) return false
    if (files.length === 0) return true

    // The places are taken **now**, in the order the files arrived — before anything is awaited.
    const slots = files.map((file) => ({ file, key: `pending-${String(++nextKey)}` }))
    change((current) => reserve(current, slots.map((slot) => slot.key)))

    // Measured in parallel — they are independent, and a four-screenshot paste should not take
    // four times as long as one (`async-parallel`). Each fills its own place as it finishes.
    const job = Promise.all(
      slots.map(async ({ file, key }) => {
        const { thumbnail, width, height } = await measureAndThumbnail(file)
        // Removed while it measured, or the dialog is gone: no preview to make, and none to leak.
        if (!latest.current.some((entry) => entry.key === key)) return
        const previewUrl = URL.createObjectURL(file)
        urls.current.push(previewUrl)
        change((current) => fill(current, { key, state: 'pending', file, previewUrl, width, height, thumbnail }))
      }),
    ).then(
      () => undefined,
      () => {
        // `measureAndThumbnail` never rejects, so this is unreachable in practice. Letting go of the
        // places anyway beats a strip holding "Adding…" forever and a save that can never settle.
        const keys = new Set(slots.map((slot) => slot.key))
        change((current) => current.filter((entry) => !(entry.state === 'measuring' && keys.has(entry.key))))
      },
    )
    measuring.current.add(job)
    void job.finally(() => measuring.current.delete(job))
    return true
  }, [change])

  const settled = useCallback(async () => {
    held.current = true
    // A loop, although nothing new can start once held: a measurement begun before it may still be running.
    while (measuring.current.size > 0) await Promise.all([...measuring.current])
    return latest.current
  }, [])

  const release = useCallback(() => {
    held.current = false
  }, [])

  /**
   * Removing revokes the preview immediately rather than waiting for unmount.
   *
   * He pastes all day and corrects often; holding every rejected screenshot in memory until the
   * dialog closes is a slow session with nothing on screen to explain it. The URL is dropped from
   * the list too, so unmount does not revoke it twice.
   */
  const remove = useCallback((index: number) => {
    if (held.current) return
    const entry = latest.current[index]
    if (entry?.state === 'pending') {
      URL.revokeObjectURL(entry.previewUrl)
      urls.current = urls.current.filter((url) => url !== entry.previewUrl)
    }
    change((current) => removeAt(current, index))
  }, [change])

  const move = useCallback((index: number, delta: number) => {
    if (held.current) return
    change((current) => moveBy(current, index, delta))
  }, [change])

  /**
   * The preview swaps from the local blob to the stored thumbnail, so the object URL is revoked
   * here as it is on removal — the image has not gone anywhere, but this copy of it has.
   */
  const markUploaded = useCallback((key: string, image: CardImage) => {
    const entry = latest.current.find((candidate) => candidate.key === key)
    if (entry?.state === 'pending') {
      URL.revokeObjectURL(entry.previewUrl)
      urls.current = urls.current.filter((url) => url !== entry.previewUrl)
    }
    change((current) => markUploadedIn(current, key, image))
  }, [change])

  return { staged, add, remove, move, markUploaded, settled, release }
}
