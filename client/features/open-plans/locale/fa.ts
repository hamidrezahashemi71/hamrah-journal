import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** Approved by the owner in `FARSI_COPY_REVIEW.md` §8 (D-162). */
const fa = {
  heading: 'پلن‌های باز',
  empty: 'پلن بازی نیست. هر پلن تا وقتی معامله‌ای از آن ثبت نشود اینجا می‌ماند.',
} satisfies Words<typeof en>

export default fa
