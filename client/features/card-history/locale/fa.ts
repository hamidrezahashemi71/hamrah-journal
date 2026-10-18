import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §72 — `title` is his own words from the brief; the other two PROPOSED. */
const fa = {
  title: (count: number): string => `تاریخچهٔ ویرایش (${String(count)})`,
  loading: 'در حال خواندن تاریخچه…',
  loadError: 'تاریخچه خوانده نشد.',
} satisfies Words<typeof en>

export default fa
