import type en from './en.ts'

/** §35: «واریز یا برداشت» approved; «واریز» and «برداشت» are §33's. The form's words are §34, PROPOSED (23B-5). */
const words: typeof en = {
  name: 'واریز/برداشت', // its chip (his §137 Q2, 2026-11-20); sentences keep «واریز یا برداشت»
  label: 'واریز یا برداشت',
  noun: { one: 'واریز یا برداشت', other: 'واریز یا برداشت' },
  deposit: 'واریز',
  withdrawal: 'برداشت',
  note: 'یادداشت',
  amount: 'مبلغ',
  ticket: 'تیکت',
  locked: 'مبلغ، تیکت و زمان از متاتریدر است و همان‌طور که نوشته مانده.',
}

export default words
