import type en from './en.ts'
import type { Words } from './words.ts'

/** Approved by the owner in `FARSI_COPY_REVIEW.md` §1 (12b-2); the tab carries the name only (R7). */
const fa = {
  title: 'همراه',
  notFound: {
    title: 'پیدا نشد',
    body: 'این نشانی به جایی در این ژورنال نمی‌رسد.',
  },
} satisfies Words<typeof en>

export default fa
