import { useCallback, useEffect, useRef, useState } from 'react'

import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import {
  append,
  markUploaded as markUploadedIn,
  moveBy,
  removeAt,
  stageExisting,
  type PendingImage,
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
  /** True while a paste is being measured, so the strip can say something is coming. */
  adding: boolean
  add: (files: readonly File[]) => void
  remove: (index: number) => void
  move: (index: number, delta: number) => void
  /** Record that a pending file is now a stored image, so a retry will not send it twice. */
  markUploaded: (key: string, image: CardImage) => void
}

export function useStagedImages(existing: readonly CardImage[]): StagedImages {
  // Lazy init: the existing images are known at mount and never re-seeded from props. Re-seeding
  // would throw away pasted-but-unsaved files the moment the day refetched underneath the dialog.
  const [staged, setStaged] = useState<StagedImage[]>(() => stageExisting(existing))
  const [adding, setAdding] = useState(false)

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

  const add = useCallback((files: readonly File[]) => {
    if (files.length === 0) return
    setAdding(true)

    // Measured in parallel — they are independent, and a four-screenshot paste should not take
    // four times as long as one (`async-parallel`).
    void Promise.all(
      files.map(async (file): Promise<PendingImage> => {
        const { thumbnail, width, height } = await measureAndThumbnail(file)
        const previewUrl = URL.createObjectURL(file)
        urls.current.push(previewUrl)
        return { key: `pending-${String(++nextKey)}`, state: 'pending', file, previewUrl, width, height, thumbnail }
      }),
    ).then(
      (added) => {
        setStaged((current) => append(current, added))
        setAdding(false)
      },
      () => {
        // `measureAndThumbnail` never rejects, so this is unreachable in practice. Clearing the
        // flag anyway costs nothing and beats a strip stuck saying "adding…" forever.
        setAdding(false)
      },
    )
  }, [])

  /**
   * Removing revokes the preview immediately rather than waiting for unmount.
   *
   * He pastes all day and corrects often; holding every rejected screenshot in memory until the
   * dialog closes is a slow session with nothing on screen to explain it. The URL is dropped from
   * the list too, so unmount does not revoke it twice.
   */
  const remove = useCallback((index: number) => {
    setStaged((current) => {
      const entry = current[index]
      if (entry?.state === 'pending') {
        URL.revokeObjectURL(entry.previewUrl)
        urls.current = urls.current.filter((url) => url !== entry.previewUrl)
      }
      return removeAt(current, index)
    })
  }, [])

  const move = useCallback((index: number, delta: number) => {
    setStaged((current) => moveBy(current, index, delta))
  }, [])

  /**
   * The preview swaps from the local blob to the stored thumbnail, so the object URL is revoked
   * here as it is on removal — the image has not gone anywhere, but this copy of it has.
   */
  const markUploaded = useCallback((key: string, image: CardImage) => {
    setStaged((current) => {
      const entry = current.find((candidate) => candidate.key === key)
      if (entry?.state === 'pending') {
        URL.revokeObjectURL(entry.previewUrl)
        urls.current = urls.current.filter((url) => url !== entry.previewUrl)
      }
      return markUploadedIn(current, key, image)
    })
  }, [])

  return { staged, adding, add, remove, move, markUploaded }
}
