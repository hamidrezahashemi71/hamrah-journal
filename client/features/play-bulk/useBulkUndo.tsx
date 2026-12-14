import { z } from 'zod'

import { UndoRefusalSchema } from '../../../shared/schemas/play-bulk.ts'
import { ApiRefusal } from '../../app/errors.ts'
import { sentence } from '../../app/locale/isolate.ts'
import { useErrorText, useWords } from '../../app/locale/useWords.ts'
import { UNDO_TOAST_MS, useToast } from '../../design/index.ts'
import { useSettingsLists } from '../settings/index.ts'
import { undoChange } from './api.ts'
import { codeList } from './codeList.ts'
import { PLAY_BULK_WORDS } from './locale/index.ts'
import { undoHeldBy } from './rows.ts'

/** One way back for the toast's «واگرد» and the dialog's top line: the same call, and the same words for what came of it. */
export type TakeBack = (batchId: string) => Promise<void>

/** The cards a refusal names, or none — read as the server wrote them, never trusted to be there. */
export function heldCardsOf(cause: unknown): ReturnType<typeof undoHeldBy> {
  if (!(cause instanceof ApiRefusal)) return []
  const read = z.array(UndoRefusalSchema).safeParse(cause.detail.cards)
  return read.success ? undoHeldBy(read.data) : []
}

export function useBulkUndo(accountId: string): TakeBack {
  const words = useWords(PLAY_BULK_WORDS)
  const errorText = useErrorText()
  const say = useToast()
  const { reload } = useSettingsLists()
  return async (batchId) => {
    const key = `play-bulk-undo-${batchId}`
    try {
      const { reverted, joined } = await undoChange(accountId, batchId)
      reload() // the plays' own "in use" counts
      // A card that joined since keeps the new play: named, and on screen for as long as an undo is.
      if (joined.length === 0) say({ key, tone: 'info', text: words.undone(reverted) })
      else say({ key, tone: 'info', text: sentence(words.undone(reverted), ' · ', words.joined(codeList(joined))), lifeMs: UNDO_TOAST_MS })
    } catch (cause: unknown) {
      const [held] = heldCardsOf(cause)
      const text = held !== undefined ? words.held[held.why](codeList(held.refs)) : cause instanceof ApiRefusal ? words.undoError : errorText(cause, words.undoError)
      say({ key, tone: 'error', text })
    }
  }
}
