import { announceDayChanged } from '../../../../../app/dayChanged.ts'
import { ApiRefusal, ClientRefusal } from '../../../../../app/errors.ts'
import { OUTSIDE_WORDS } from './locale/index.ts'

/**
 * **A plan file's create, refused, in his words** (SCAN-2, D-1271; the server's two codes, D-1270). `INBOX_TAKEN`: a plan of this
 * file is already saved — most often by this very press, whose first answer was lost — so the day is read again and the line
 * sends him to look for its card, never to press again. Any other cause comes back as it was.
 */
export function inHisWords(cause: unknown): unknown {
  if (!(cause instanceof ApiRefusal)) return cause
  if (cause.refused === 'INBOX_TAKEN') {
    announceDayChanged()
    return ClientRefusal.of(OUTSIDE_WORDS, (words) => words.fileTaken)
  }
  return cause.refused === 'INBOX_GONE' ? ClientRefusal.of(OUTSIDE_WORDS, (words) => words.fileGone) : cause
}
