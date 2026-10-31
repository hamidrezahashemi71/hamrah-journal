import type { Words } from '../../../../../../app/locale/words.ts'
import type en from './en.ts'

/** `FARSI_COPY_REVIEW.md` §101 — PROPOSED with the UX-7 plan, approved with it 2026-10-31 (D-844). */
const fa = {
  add: 'افزودن سناریو',
  remove: 'حذف سناریو',
  legend: 'سناریو',
  entry: 'قیمت ورود',
  trigger: 'ماشه',
  invalidation: 'ابطال',
  grade: 'درجه (اختیاری)',
  incomplete: (fields: string): string => `سناریو کامل نیست: ${fields} خالی است.`,
  list: '، ',
  rows: {
    trigger: (line: string): string => `ماشه: ${line}`,
    invalidation: (line: string): string => `ابطال: ${line}`,
    grade: (grade: string): string => `درجه: ${grade}`,
  },
} satisfies Words<typeof en>

export default fa
