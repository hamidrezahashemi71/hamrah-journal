import { useState } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { TextInput } from '../../design/index.ts'
import type { DrawnReading } from './captions.ts'
import { cleanTyped, converterView, presentOf, shiftOf, type ConverterView, type Side, type Typed } from './convert.ts'
import { DAY_CLOCK_WORDS } from './locale/index.ts'
import styles from './Converter.module.css'

/**
 * **His clock ⇄ the broker's, under the last read** (CLOCK-1 AMENDMENT A, D-1169; ruled 2026-11-30 14:25 — Q1 = A: clock →
 * «آخرین خواندن از متاتریدر» → this; Q2 = A: the two fields always shown). Two small HH:MM fields, «محلی» and «بروکر», digits
 * only, left to right; typing in either fills the other at once — no button; empty by default, the present minute as each
 * placeholder; Esc in a field, or ×, clears both. It converts by the reading the face draws, handed in — no offset, timer or
 * read of its own. Where the face's offset is not today's, the same faint mark; another day, «روز بعد» / «روز قبل» under
 * the converted time; no offset known — it says so and converts nothing.
 */
export function Converter({ reading, localOffsetMinutes }: { reading: DrawnReading; localOffsetMinutes: number }) {
  const [typed, setTyped] = useState<Typed | null>(null)
  return (
    <ConverterFields
      view={converterView(typed, shiftOf(reading, localOffsetMinutes))}
      present={presentOf(reading)}
      stale={reading.shows === 'broker' ? reading.staleDay : null}
      onType={(side, text) => {
        const clean = cleanTyped(text)
        setTyped(clean === '' ? null : { side, text: clean })
      }}
      onClear={() => { setTyped(null) }}
    />
  )
}

/** The converter as drawn — its state handed in, so the static-markup tests draw any of it. */
export function ConverterFields({ view, present, stale, onType, onClear }: {
  view: ConverterView
  /** Each clock's present minute, the placeholders; null where the broker's cannot be said. */
  present: Readonly<Record<Side, string | null>>
  /** The face's stale mark: the broker day the offset was measured on, while that is not today's. */
  stale: string | null
  onType: (side: Side, text: string) => void
  onClear: () => void
}) {
  const words = useWords(DAY_CLOCK_WORDS)
  const typed = view.local !== '' || view.broker !== ''
  const field = (side: Side) => (
    <div className={styles.field}>
      <label className={styles.label}>
        {words.converter[side]}
        <TextInput
          dir="ltr" inputMode="numeric" maxLength={5} autoComplete="off" value={view[side]} placeholder={present[side] ?? undefined}
          onChange={(event) => { onType(side, event.currentTarget.value) }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !typed) return
            event.preventDefault()
            onClear()
          }}
          data-converter-field={side}
        />
      </label>
      {view.day?.side === side && (
        <span className={styles.day} data-converter-day={view.day.step > 0 ? 'next' : 'previous'}>
          {view.day.step > 0 ? words.converter.nextDay : words.converter.previousDay}
        </span>
      )}
    </div>
  )
  return (
    <div className={styles.converter} role="group" aria-label={words.converter.name} data-converter={view.known ? 'known' : 'unknown'}>
      <div className={styles.row}>
        {field('local')}
        {field('broker')}
        {typed && (
          <button type="button" className={styles.clear} aria-label={words.converter.clear} title={words.converter.clear} onClick={onClear} data-converter-clear>
            ×
          </button>
        )}
      </div>
      {stale !== null && <p className={styles.note} data-converter-stale={stale}>{words.measured(stale)}</p>}
      {!view.known && <p className={styles.note} data-converter-unknown>{words.converter.unknown}</p>}
    </div>
  )
}
