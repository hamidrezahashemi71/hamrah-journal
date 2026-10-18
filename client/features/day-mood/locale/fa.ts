import { MOOD_LABELS } from '../../../../shared/day-mood/labels.ts'
import type { Mood } from '../../../../shared/schemas/day-mood.ts'
import type { Words } from '../../../app/locale/words.ts'
import type en from './en.ts'

const names = Object.fromEntries(Object.entries(MOOD_LABELS).map(([mood, label]) => [mood, label.fa])) as Readonly<Record<Mood, string>>

/** §73 — PROPOSED, awaiting the owner's ruling. «حال و هوا»، «ثبت نشده» and the note's hint are his words. */
const words: Words<typeof en> = {
  title: 'حال و هوا',
  names,
  unset: 'ثبت نشده',
  chip: (name: string): string => `حال و هوا: ${name} — برای تغییر بزنید`,
  chipReadOnly: (name: string): string => `حال و هوا: ${name}`,
  pick: 'حالتان چطور است؟',
  note: 'یادداشت (اختیاری) — اول بنویسید، بعد انتخاب کنید',
  noteOnlyWithChange: 'یادداشت فقط با تغییر حال و هوا ثبت می‌شود',
  pastDay: 'فقط حال و هوای روز جاری را می‌توان ثبت کرد.',
  noClock: 'هنوز نه: ساعت بروکر برای این حساب سنجیده نشده است.',
  saveError: 'ذخیره نشد — دوباره امتحان کنید.',
}

export default words
