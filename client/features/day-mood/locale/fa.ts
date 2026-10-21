import { MOOD_LABELS } from '../../../../shared/day-mood/labels.ts'
import type { Mood } from '../../../../shared/schemas/day-mood.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

const names = Object.fromEntries(Object.entries(MOOD_LABELS).map(([mood, label]) => [mood, label.fa])) as Readonly<Record<Mood, string>>

/** §73 — APPROVED by the owner, 2026-10-18 (D-620): the heading and the note's placeholder are his words, as are «حال و هوا»، «ثبت نشده» and the note's hint. */
const words: Words<typeof en> = {
  title: 'حال و هوا',
  names,
  unset: 'ثبت نشده',
  // §79 (GREEN-2): his words, from the brief.
  unsetToday: 'حال امروز ثبت نشده',
  afterResult: 'حالت الان؟',
  chip: (name: string): string => `حال و هوا: ${name} — برای تغییر بزنید`,
  chipReadOnly: (name: string): string => `حال و هوا: ${name}`,
  pick: 'الان چه حالی داری؟',
  note: 'یادداشت (اختیاری) — بعد از نوشتن، حالت را انتخاب کنید',
  noteOnlyWithChange: 'یادداشت فقط با تغییر حال و هوا ثبت می‌شود',
  pastDay: 'فقط حال و هوای روز جاری را می‌توان ثبت کرد.',
  noClock: 'هنوز نه: ساعت بروکر برای این حساب سنجیده نشده است.',
  saveError: 'ذخیره نشد — دوباره امتحان کنید.',
}

export default words
