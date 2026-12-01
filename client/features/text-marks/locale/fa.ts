import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §154, PROPOSED — «عکس» is the word he writes his references with (46 times in his journal). */
const words: Words<typeof en> = {
  pictureWord: 'عکس',
  goToPicture: (n: number): string => `رفتن به عکس ${String(n)}`,
}

export default words
