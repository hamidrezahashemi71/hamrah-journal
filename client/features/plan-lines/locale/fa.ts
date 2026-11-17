import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/** §118, APPROVED 2026-11-12 (D-963) — «نمایش روی چارت» is the owner's own label (his brief of 2026-11-10); Q1: the failure line keeps ★'s shape. */
const words: Words<typeof en> = {
  show: 'نمایش روی چارت',
  on: 'روشن', // §129, PROPOSED
  off: 'خاموش',
  error: 'نمایش روی چارت ذخیره نشد.',
}

export default words
