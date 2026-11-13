import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §124 — PROPOSED, for the owner's ruling (PLAY-1A). «پلی» and «بدون پلی» are his (the brief). */
const fa = {
  label: 'پلی',
  none: 'بدون پلی',
  required: 'یک پلی انتخاب کنید — یا «بدون پلی».',
  side: { LONG: 'خرید', SHORT: 'فروش' },
  untagged: {
    title: (n: number): string => `معامله‌های امروز بدون پلی: ${String(n)} — برای هر کدام یک انتخاب`,
    saved: 'پلی ثبت شد',
    failed: (why: string): string => `ثبت نشد: ${why}`,
  },
} satisfies Words<typeof en>

export default fa
