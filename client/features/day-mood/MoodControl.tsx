import * as Menu from '@radix-ui/react-dropdown-menu'
import { useEffect, useState, type KeyboardEvent } from 'react'

import { currentMood } from '../../../shared/day-mood/current.ts'
import { MOOD_NOTE_MAX, MOODS, NOT_ONE_LINE, type DayMoodsView, type Mood } from '../../../shared/schemas/day-mood.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Resource } from '../../app/useResource.ts'
import { setDayMood } from './api.ts'
import { DAY_MOOD_WORDS } from './locale/index.ts'
import { markAsked, wasAsked } from './moodAsked.ts'
import { MOOD_LOOKS, MoodIcon } from './moods.tsx'
import styles from './MoodControl.module.css'

/** A note as the table takes it: one line, no tab or NUL (`day_mood_note_is_one_short_line`), no space at either end. */
const oneLine = (text: string): string => text.replace(new RegExp(NOT_ONE_LINE.source, 'g'), ' ').trim()

/**
 * **«حال و هوا» at the end of the context row** (FIELD-1F, D-612…D-615): the mood in force as its icon and name — the
 * icon alone on a phone, the name in the tooltip — and a press opens the eight on Radix's menu (focus, arrow keys, Esc,
 * a press outside, the side it opens on in Farsi: `HeaderMenu`'s reasons, D-595).
 *
 * - **One press sets a mood.** The note is optional and typed first, above the eight; picking saves it with the mood.
 * - **The mood in force is pressed and does nothing** — its note neither (owner's answer Q3), which the note box's
 *   tooltip says: «یادداشت فقط با تغییر حال و هوا ثبت می‌شود»; the box is emptied, so the ignored note cannot ride on
 *   the next mood. The server holds the same rule.
 * - **Only the current day takes one** (the server judges, `refused`): a past day shows its last mood, and no menu.
 * - A failed save says so beside the chip and keeps the note typed (UX rule 4).
 */
export function MoodControl({ accountId, day, moods }: { accountId: string; day: string; moods: Resource<DayMoodsView> }) {
  const words = useWords(DAY_MOOD_WORDS)
  const [note, setNote] = useState('')
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle')
  const [open, setOpen] = useState(false)

  const current = currentMood(moods.data?.rows ?? [])
  const refused = moods.data?.refused ?? null
  // GREEN-2 (D-669): the day that takes a mood and has none says so — «حال امروز ثبت نشده» — until he sets one.
  const unset = moods.data !== null && refused === null ? words.unsetToday : words.unset
  const name = current === null ? unset : words.names[current.mood]
  const tone = current === null ? styles.unset : styles[MOOD_LOOKS[current.mood].tone]

  // GREEN-2 item 2a (D-669): the first open of a broker day with no mood yet opens the picker by itself, once — closing
  // it is the skip. Only the day that takes a mood is asked; a past day never is.
  const askNow = moods.data !== null && refused === null && moods.data.rows.length === 0 && moods.data.day === day
  useEffect(() => {
    if (!askNow || wasAsked(() => window.localStorage, accountId, day)) return
    markAsked(() => window.localStorage, accountId, day)
    setOpen(true)
  }, [askNow, accountId, day])
  const face = (
    <>
      {current === null ? <span className={styles.dot} aria-hidden="true" /> : <MoodIcon mood={current.mood} />}
      <span className={styles.name} data-mood-name>{name}</span>
    </>
  )

  async function pick(mood: Mood): Promise<void> {
    // The mood in force: nothing to write, and its note is dropped with it (Q3) — never left to ride on the next mood.
    if (current?.mood === mood) { setNote(''); return }
    setState('saving')
    try {
      await setDayMood(accountId, day, { mood, note: oneLine(note) })
      setNote('')
      setState('idle')
    } catch {
      setState('failed')
    }
  }

  // Keys typed into the note are the note's: Radix's menu would take a letter as a search and move the focus to an item.
  const onNoteKey = (event: KeyboardEvent<HTMLInputElement>): void => { if (event.key !== 'Escape') event.stopPropagation() }

  if (moods.data === null || refused !== null) {
    const why = refused === 'NO_CLOCK' ? ` — ${words.noClock}` : refused === 'NOT_TODAY' ? ` — ${words.pastDay}` : ''
    return <span className={`${styles.chip} ${styles.readOnly} ${tone}`} title={`${words.chipReadOnly(name)}${why}`} data-mood-chip data-day-mood={current?.mood ?? 'UNSET'}>{face}</span>
  }

  return (
    <span className={styles.mood}>
      {state === 'failed' && <span className={styles.error} role="alert">{words.saveError}</span>}
      <Menu.Root modal={false} open={open} onOpenChange={setOpen}>
        <Menu.Trigger className={`${styles.chip} ${tone}`} disabled={state === 'saving'} aria-label={words.chip(name)} title={words.chip(name)} data-mood-chip data-day-mood={current?.mood ?? 'UNSET'}>
          {face}
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className={styles.menu} align="end" sideOffset={4} collisionPadding={8} data-mood-menu>
            <Menu.Label className={styles.menuLabel}>{words.pick}</Menu.Label>
            <input
              className={styles.note} dir="auto" maxLength={MOOD_NOTE_MAX} placeholder={words.note} aria-label={words.note} title={words.noteOnlyWithChange}
              value={note} onChange={(event) => { setNote(event.target.value) }} onKeyDown={onNoteKey} data-mood-note
            />
            <Menu.RadioGroup value={current?.mood ?? ''}>
              {MOODS.map((mood) => (
                <Menu.RadioItem key={mood} value={mood} className={styles.item} onSelect={() => { void pick(mood) }} data-mood-choice={mood}>
                  <MoodIcon mood={mood} />
                  <span>{words.names[mood]}</span>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
    </span>
  )
}
