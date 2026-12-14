import type { PlayBulkPreview } from '../../../shared/schemas/play-bulk.ts'
import { useResource } from '../../app/useResource.ts'
import { readPreview } from './api.ts'
import { askedKey, type BulkAsked, tooManyCodes } from './rows.ts'

/** How long after the last key or press the preview is asked again. */
export const PREVIEW_AFTER_MS = 300

interface Answer {
  readonly key: string
  readonly target: string | null
  readonly preview: PlayBulkPreview
}

export interface BulkPreviewRead {
  /** The last answer, and the play it was asked of — drawn while the next one is on its way. */
  readonly answer: Answer | null
  /** Whether it is the answer to what stands in the dialog now: only such a one is confirmed. */
  readonly current: boolean
  readonly error: string | null
  readonly again: () => void
}

/**
 * **The preview, read again as he types** (SETUP-BULK-1, D-1190): 300 ms after the last key, with no press of its own. A question
 * overtaken by the next is dropped, waiting or asked (`useResource` aborts it). It is on the write bus, so it reads again after
 * his own undo, and after any write that could have changed a card it names.
 */
export function useBulkPreview(accountId: string, asked: BulkAsked): BulkPreviewRead {
  const key = askedKey(asked)
  const opening = asked.refs.length === 0 && asked.target === null
  const read = useResource<Answer>(
    async (signal) => {
      await still(opening ? 0 : PREVIEW_AFTER_MS, signal)
      return { key, target: asked.target, preview: await readPreview(accountId, tooManyCodes(asked) ? [] : asked.refs, asked.target, signal) }
    },
    [accountId, key],
    { refetch: 'on-day-change' },
  )
  return { answer: read.data, current: read.data?.key === key && !read.loading && read.error === null, error: read.error, again: read.reload }
}

/** Resolves once nothing has overtaken it for `ms`. */
function still(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer)
      reject(new DOMException('overtaken', 'AbortError'))
    }, { once: true })
  })
}
