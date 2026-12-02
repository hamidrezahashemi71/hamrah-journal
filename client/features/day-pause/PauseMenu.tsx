import * as Menu from '@radix-ui/react-dropdown-menu'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

import type { DayPauseChoice } from '../../../shared/schemas/day-pause.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, HeaderMenuFold, HeaderMenuLabel, HeaderMenuNote, HeaderMenuSeparator, IconButton, TextInput } from '../../design/index.ts'
// The card «…»'s own list (D-595), so every menu of the app reads as one family — as the plan's «▾» and the theme menu do.
import menu from '../../design/HeaderMenu.module.css'
import { startPause } from './api.ts'
import { DAY_PAUSE_WORDS } from './locale/index.ts'
import { choiceRows, timeAt, untilAnswer, type TradingDay } from './pauseText.ts'
import styles from './DayPause.module.css'

/**
 * **The pause press and its popover** (PAUSE-1 §2.6, ruled 2026-11-25 15:42) — a small menu, not a dialog: «مکث معامله», what a
 * pause never touches, «تا خودم ادامه دهم», 15 / 30 / 60 minutes with their ends, and «تا ساعت …» folded with its time box.
 *
 * - **A choice past the trading day's end is shut, with its reason** — by the server's own rule (`pauseEndOf`), never clamped.
 * - **A press writes `PUT …/day-pause`**; on success the menu closes and the row shows the pause (the rules are read again).
 *   A refusal keeps the menu open with its sentence inline (D-818) — never a toast of English.
 * - **The time box's keys stop at the box** (Radix's type-ahead would jump to «15 دقیقه» on a typed "1"), but Esc and Tab;
 *   Enter in it presses «مکث». Esc closes the menu, never the page under it; the focus returns to the press.
 */
export function PauseMenu({ accountId, day, pressRef, onPaused }: {
  accountId: string
  day: TradingDay
  /** The press's element, as it mounts — the row hands it the focus after a resume. */
  pressRef: (element: HTMLButtonElement | null) => void
  onPaused: () => void
}) {
  const words = useWords(DAY_PAUSE_WORDS)
  const [open, setOpen] = useState(false)
  // The menu's clock: read as it opens, so each choice's end is said as of that moment (and again at each open).
  const [openedAt, setOpenedAt] = useState(0)
  const [folded, setFolded] = useState(true)
  const [text, setText] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const boxRef = useRef<HTMLInputElement>(null)
  const fieldId = useId()

  useEffect(() => { if (!folded) boxRef.current?.focus() }, [folded])

  const openChange = (next: boolean): void => {
    setOpen(next)
    if (!next) return
    setOpenedAt(Date.now())
    setFolded(true)
    setText('')
    setNote(null)
  }

  const choose = async (choice: DayPauseChoice): Promise<void> => {
    setBusy(true)
    setNote(null)
    try {
      const answer = await startPause(accountId, choice)
      if ('pause' in answer) {
        onPaused()
        setOpen(false)
        return
      }
      setNote(refusalWords(answer.refused))
    } catch {
      setNote(words.failed.pause)
    } finally {
      setBusy(false)
    }
  }
  // The server's code in his words: its own sentence, or — an end it refused — the shut choice's or the box's reason.
  const endAt = timeAt(day.edge.clock, day.endMs, words)
  const refusalWords = (code: string): string =>
    isRefusal(code, words.refused) ? words.refused[code]
      : code === 'PAST_DAY_END' ? words.menu.shut(endAt)
      : code === 'NOT_LATER' ? words.menu.fieldError(endAt)
      : words.failed.pause

  const rows = choiceRows(openedAt, day, words)
  const until = untilAnswer(text, openedAt, day, words)
  const pressUntil = (): void => { if ('choice' in until) void choose(until.choice) }
  // The box keeps its keys from the menu's type-ahead and arrows; Esc and Tab are the menu's, Enter presses «مکث».
  const keepKeys = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape' || event.key === 'Tab') return
    event.stopPropagation()
    if (event.key === 'Enter') {
      event.preventDefault()
      pressUntil()
    }
  }

  return (
    <Menu.Root modal={false} open={open} onOpenChange={openChange}>
      <Menu.Trigger asChild>
        <IconButton ref={pressRef} icon="pause" size="mark" label={words.pause.name} hint={words.pause.hint} data-day-pause />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className={menu.content} align="end" sideOffset={4} collisionPadding={8} aria-label={words.menu.heading} data-day-pause-menu data-own-click>
          <HeaderMenuLabel>{words.menu.heading}</HeaderMenuLabel>
          <HeaderMenuNote>{words.menu.note}</HeaderMenuNote>
          <HeaderMenuSeparator />
          {rows.map((row) => (
            <Menu.Item key={row.key} className={menu.item} disabled={row.shut || busy} data-day-pause-choice={row.key}
              onSelect={(event) => { event.preventDefault(); void choose(row.choice) }}>
              <span className={styles.choice}>
                <span>{row.label}</span>
                {row.line !== null && <span className={styles.line}>{row.line}</span>}
              </span>
            </Menu.Item>
          ))}
          <HeaderMenuFold open={!folded} onToggle={() => { setFolded(!folded) }} data-day-pause-until>{words.menu.until}</HeaderMenuFold>
          {!folded && (
            <div className={styles.until}>
              <label htmlFor={fieldId}>{words.menu.field[day.edge.clock.zone]}</label>
              <span className={styles.time}>
                <TextInput ref={boxRef} id={fieldId} dir="ltr" inputMode="numeric" autoComplete="off" value={text} invalid={'error' in until}
                  aria-describedby={`${fieldId}-said`} data-day-pause-time onKeyDown={keepKeys} onChange={(event) => { setText(event.target.value) }} />
              </span>
              <span className={styles.local} id={`${fieldId}-said`} role={'error' in until ? 'alert' : undefined}>
                {'error' in until ? until.error : 'local' in until ? until.local : ''}
              </span>
              <Button size="sm" variant="secondary" disabled={!('choice' in until) || busy} data-day-pause-until-press onClick={pressUntil}>{words.menu.press}</Button>
            </div>
          )}
          {note !== null && <HeaderMenuNote role="alert">{note}</HeaderMenuNote>}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** Whether the server's code is one of the refusals said in words of their own. */
function isRefusal<T extends object>(code: string, said: T): code is Extract<keyof T, string> {
  return Object.hasOwn(said, code)
}
