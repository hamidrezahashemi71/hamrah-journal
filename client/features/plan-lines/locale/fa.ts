import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

/**
 * §118, APPROVED 2026-11-12 (D-963) — «نمایش روی چارت» is the owner's own label (his brief of 2026-11-10); Q1: the failure line keeps ★'s shape.
 * §142, APPROVED 2026-11-22 (UX-11 item 3, D-1067; his Q1 «بخشی», Q2 «چارت», as proposed): «بخشی», the panel's «چارت»
 * row and its three switches — the lines named as the panel's own figures above them name their prices
 * (`cards/risk/locale` `position`).
 */
const words: Words<typeof en> = {
  show: 'نمایش روی چارت',
  on: 'روشن', // §129, PROPOSED
  off: 'خاموش',
  partly: (drawn) => `بخشی: ${drawn}`, // §142 Q1, APPROVED
  nothingDrawn: 'روشن، ولی هیچ خطی از آن کشیده نمی‌شود', // §142, APPROVED
  error: 'نمایش روی چارت ذخیره نشد.',
  line: { entry: 'قیمت ورود', stop: 'حد ضرر', target: 'حد سود' },
  panel: {
    chart: 'چارت', // §142 Q2, APPROVED
    group: 'خط‌های روی چارت',
    lineOn: { entry: 'خط قیمت ورود روی چارت', stop: 'خط حد ضرر روی چارت', target: 'خط حد سود روی چارت' },
  },
  reason: {
    longLabel: (max) => `معنا بیش از ${max} نویسه است`, // §157 row 37, APPROVED 2026-12-03 (CHART-1)
  },
}

export default words
