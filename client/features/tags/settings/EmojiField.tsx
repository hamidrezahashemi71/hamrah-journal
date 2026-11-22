import { useDirection } from '@radix-ui/react-direction'
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'

import { useWords } from '../../../app/locale/useWords.ts'
import { Button, TextInput, useDismiss, type DismissedBy } from '../../../design/index.ts'
import { TAG_WORDS } from '../locale/index.ts'
import styles from '../Tags.module.css'
import { loadEmoji, searchEmoji, stepIn, type EmojiEntry } from './emojiGrid.ts'

/**
 * **«ایموجی (اختیاری)» with a box of emoji under it** (UX-11 item 21, D-1071) — the add row's and the pencil's edit row's,
 * both `TagFields`. A press on the field, or the focus arriving in it, opens the box in place under it: a search over the
 * English names, «بدون ایموجی», and the grid. A press on an emoji fills the field, closes the box and hands the focus back
 * to the field (without opening it again). Esc and a press outside close it and change nothing — the box's own Esc never
 * reaches the edit row's cancel. Typing or pasting into the field closes it and still works (Windows' Win + . too); the
 * length rule is the form's, unchanged. Its list is read the first time it opens, from the journal's own bundle.
 */
export function EmojiField({ id, value, onChange }: { id: string; value: string; onChange: (next: string) => void }) {
  const words = useWords(TAG_WORDS).picker
  const rtl = useDirection() === 'rtl'
  const boxId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [list, setList] = useState<readonly EmojiEntry[] | null>(null)
  const [active, setActive] = useState(0)
  const [anchor, setAnchor] = useState<'start' | 'end'>('start')
  const field = useRef<HTMLInputElement>(null)
  const wrap = useRef<HTMLSpanElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const returning = useRef(false)
  const inside = useMemo(() => [wrap], [])
  const shown = list === null ? [] : searchEmoji(list, query)

  const show = (): void => {
    if (returning.current) { returning.current = false; return }
    setOpen(true)
    if (list === null) void loadEmoji().then(setList)
  }
  const close = useCallback((): void => { setOpen(false); setQuery(''); setActive(0); setAnchor('start') }, [])
  const closeToField = useCallback((): void => {
    close()
    // The mark lives only through the focus call: its focus event (if one fires) reads it; nothing later can.
    returning.current = true
    field.current?.focus()
    returning.current = false
  }, [close])
  // An Esc from inside the field or its box is `keepEsc`'s — it closes and hands the focus back, and must find the box
  // still there to do it; one from elsewhere, or a press outside, only closes.
  const dismiss = useCallback((by: DismissedBy): void => {
    if (by === 'escape' && wrap.current?.contains(document.activeElement) === true) return
    close()
  }, [close])
  useDismiss(open, inside, dismiss)

  // A box that would leave the window at the line's end is laid against the field's end instead (a phone's narrow row).
  useLayoutEffect(() => {
    const rect = box.current?.getBoundingClientRect()
    if (!open || rect === undefined) return
    if (rtl ? rect.left < 0 : rect.right > window.innerWidth) setAnchor('end')
  }, [open, rtl, list])

  const pick = (emoji: string): void => {
    onChange(emoji)
    closeToField()
  }
  const keepEsc = (event: KeyboardEvent): void => {
    // The box's Esc is the box's: it closes it and never reaches the edit row's own Esc (its cancel).
    if (event.key !== 'Escape' || !open) return
    event.preventDefault()
    event.stopPropagation()
    closeToField()
  }
  const step = (event: KeyboardEvent<HTMLDivElement>): void => {
    const buttons = [...(box.current?.querySelectorAll<HTMLButtonElement>('[data-emoji]') ?? [])]
    const top = buttons[0]?.offsetTop
    const columns = Math.max(1, buttons.filter((button) => button.offsetTop === top).length)
    const next = stepIn(active, event.key, buttons.length, columns, rtl)
    if (next === null) return
    event.preventDefault()
    setActive(next)
    buttons[next]?.focus()
  }

  return (
    <span ref={wrap} className={styles.emojiField} onKeyDown={keepEsc}
      // Tabbing out of the field and its box closes it; a press elsewhere is `useDismiss`'s.
      onBlur={(event) => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close() }}>
      <TextInput ref={field} id={id} value={value} maxLength={16} data-tag-emoji aria-haspopup="dialog" aria-expanded={open}
        {...(open ? { 'aria-controls': boxId } : {})}
        onFocus={show} onClick={show}
        onChange={(event) => { onChange(event.target.value); close() }} />
      {open && (
        <div ref={box} id={boxId} role="dialog" aria-label={words.box} className={styles.emojiBox} data-anchor={anchor} data-emoji-box>
          <span className={styles.emojiTop}>
            <TextInput type="search" value={query} placeholder={words.search} aria-label={words.search} data-emoji-search
              onChange={(event) => { setQuery(event.target.value); setActive(0) }}
              // Enter takes the first match — never the tag form's own Enter.
              onKeyDown={(event) => { if (event.key !== 'Enter') return; event.preventDefault(); const first = shown[0]; if (first !== undefined) pick(first.emoji) }} />
            <Button variant="ghost" size="sm" data-emoji-clear onClick={() => { pick('') }}>{words.none}</Button>
          </span>
          {list !== null && shown.length === 0 && <p className={styles.emojiEmpty} data-emoji-nothing>{words.nothing}</p>}
          <div className={styles.emojiGrid} role="group" onKeyDown={step}>
            {shown.map((entry, index) => (
              <button key={entry.emoji} type="button" className={styles.emoji} aria-label={entry.name} tabIndex={index === active ? 0 : -1}
                data-emoji={entry.emoji} onClick={() => { pick(entry.emoji) }}>
                {entry.emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </span>
  )
}
