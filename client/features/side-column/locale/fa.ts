import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §176 — **APPROVED by the owner, 2026-12-17 03:40** (COL-HIDE-1, D-1206): the two lines are the brief's own; the three
 * names were proposed — the app had no approved word for these areas (none in the review before §176).
 */
const words: Words<typeof en> = {
  hide: 'پنهان کردن این ستون',
  show: (name) => `نمایش ستون ${name}`,
  names: { clock: 'ساعت', day: 'روز', side: 'کناری' },
}

export default words
