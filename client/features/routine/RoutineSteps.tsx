import type { KeyboardEventHandler, ReactNode, Ref } from 'react'

import type { Words } from '../../app/locale/words.ts'
import { Button, Field, TextArea } from '../../design/index.ts'
import { OWN_KEYS_ATTRIBUTE } from '../cards/keymap.ts'
import { ROUTINE_STEPS, STEP_COUNT, type RoutineWeight } from './flow.ts'
import type en from './locale/en.ts'
import styles from './Routine.module.css'

/**
 * **What «آیین پیش‌بازار» draws, with no state of its own** (SMB7-C, S3, S5) — so the static-markup tests render exactly
 * what the day shows (D-034). Inline at the day's top, never a dialog and never over anything; one step per screen (P4)
 * on the raised ground behind a hairline, as SMB7-B's questions are. Every choice is its key, then its words — never a
 * glyph alone (law 1). All its parts are their own click (`data-own-click`), so a press in their padding opens nothing.
 */
type RoutineWords = Words<typeof en>

/**
 * **The offer** — one row at the date row's far end (UX-11 item 20, D-1081): what it is, «تا 10:30 بروکر», and
 * «شروع آیین» («ادامهٔ آیین» over a draft). `weight` (`routineWeight`): `CUE` before its 10:30 — the secondary ink and a
 * secondary button, the one visible cue; `QUIET` after it, or with no clock to say — the faint ink, the press in its
 * line's own type.
 */
export function RoutineOffer({ words, deadline, resumable, weight, startRef, onStart }: {
  words: RoutineWords; deadline: string; resumable: boolean; weight: RoutineWeight; startRef?: Ref<HTMLButtonElement>; onStart: () => void
}) {
  const quiet = weight === 'QUIET'
  return (
    <div className={quiet ? `${styles.place} ${styles.quietPlace}` : styles.place} role="group" aria-label={words.offer} data-routine="offer" data-routine-weight={quiet ? 'quiet' : 'cue'} data-own-click>
      <span className={styles.offerText}>{words.offer}</span>
      <span className={`${styles.offerText} ${styles.faint}`}>{deadline}</span>
      <span className={styles.offerButton}>
        <Button {...(startRef === undefined ? {} : { ref: startRef })} variant={quiet ? 'ghost' : 'secondary'} size={quiet ? 'line' : 'sm'} onClick={onStart} data-routine-start>
          {resumable ? words.resume : words.start}
        </Button>
      </span>
    </div>
  )
}

/** **A finished routine** — one quiet line at the date row's far end, its time and what it passed by. */
export function RoutineDone({ text }: { text: string }) {
  return <p className={`${styles.place} ${styles.quietPlace}`} data-routine="done">✓ {text}</p>
}

/** One numbered choice: its key, then its words; pressed when it is the answer already given. */
export interface Choice {
  readonly n: 1 | 2 | 3
  readonly label: string
  readonly pressed?: boolean
}

export function Choices({ choices, disabled, onChoose }: { choices: readonly Choice[]; disabled: boolean; onChoose: (n: 1 | 2 | 3) => void }) {
  return (
    <div className={styles.choices}>
      {choices.map((choice) => (
        <button key={choice.n} type="button" className={styles.choice} aria-pressed={choice.pressed === true} disabled={disabled}
          onClick={() => { onChoose(choice.n) }} data-routine-choice={choice.n}>
          <span className={styles.key} aria-hidden="true">{choice.n}</span>
          <span>{choice.label}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * **One step on its screen** — «مرحلهٔ 2 از 5», its name, its body, then the keys line and «بعداً». The part answers its
 * own keys (`OWN_KEYS_ATTRIBUTE`): the day's 1 / 2 / 3 and arrows stand aside while the focus is in it.
 */
export function RoutineFrame({ words, step, back, slideRef, onKeyDown, onLater, children }: {
  words: RoutineWords; step: number; back: string; slideRef?: Ref<HTMLDivElement>; onKeyDown?: KeyboardEventHandler<HTMLDivElement>
  onLater: () => void; children: ReactNode
}) {
  const name = ROUTINE_STEPS[step] ?? 'SILENCE'
  const ownsKeys = { [OWN_KEYS_ATTRIBUTE]: '' }
  return (
    <div ref={slideRef} tabIndex={-1} className={styles.slide} role="group" aria-label={words.offer} onKeyDown={onKeyDown}
      data-routine="flow" data-routine-step={name} data-own-click {...ownsKeys}>
      <p className={styles.progress}>{words.progress(step + 1, STEP_COUNT)}</p>
      <p className={styles.title}>{words.titles[name]}</p>
      {children}
      <div className={styles.foot}>
        <span>{words.keys(back)}</span>
        <Button variant="ghost" size="sm" onClick={onLater} data-routine-later>{words.later}</Button>
      </div>
    </div>
  )
}

/** Step 0: his sentence (or the invitation to write it — never a block), the account, today's news, the mood; «دیدم». */
export function BeforeChartStep({ words, identity, account, news, mood, onSeen }: {
  words: RoutineWords; identity: string | null; account: ReactNode; news: readonly string[]; mood: ReactNode; onSeen: () => void
}) {
  return (
    <>
      {identity === null
        ? <p className={styles.faint} data-routine-identity="missing">{words.identityMissing}</p>
        : <p className={styles.identity} dir="auto" data-routine-identity="set">{words.identity(identity)}</p>}
      <p className={styles.line} dir="auto" data-routine-account>{account}</p>
      <ul className={styles.lines} data-routine-news>{news.map((line) => <li key={line} dir="auto">{line}</li>)}</ul>
      <div className={styles.mood}><span>{words.mood}</span>{mood}</div>
      <Choices choices={[{ n: 1, label: words.seen }]} disabled={false} onChoose={onSeen} />
    </>
  )
}

/** Step 1: the reading and his choice on it — one of its three screens (`StructureSub`). */
export function StructureStep({ lines, choices, saving, onChoose }: {
  lines: readonly string[]; choices: readonly Choice[]; saving: boolean; onChoose: (n: 1 | 2 | 3) => void
}) {
  return (
    <>
      <ul className={styles.lines} data-routine-reading>{lines.map((line) => <li key={line} dir="auto">{line}</li>)}</ul>
      <Choices choices={choices} disabled={saving} onChoose={onChoose} />
    </>
  )
}

/** Step 2: the plans of the day and how many, then the one mandatory No-Trade line — written once. */
export function ScenariosStep({ words, levels, plans, line, written, saving, onLine, onWrite }: {
  words: RoutineWords; levels: ReactNode; plans: number; line: string; written: boolean; saving: boolean
  onLine: (text: string) => void; onWrite: () => void
}) {
  return (
    <>
      <p className={styles.line} data-routine-plans={plans}>{words.scenarios.plans(plans)}</p>
      {levels ?? <p className={styles.faint}>{words.scenarios.noLevels}</p>}
      {written
        ? <p className={styles.line} data-routine-no-trade="written">{words.scenarios.written}</p>
        : (
          <Field label={words.scenarios.lineLabel}>
            {({ id }) => <TextArea id={id} rows={2} value={line} onChange={(event) => { onLine(event.target.value) }} data-routine-no-trade="line" />}
          </Field>
        )}
      <Choices choices={[{ n: 1, label: written ? words.scenarios.next : words.scenarios.write }]} disabled={saving || (!written && line.trim() === '')} onChoose={onWrite} />
    </>
  )
}

/** Step 3: the morning card, offered — never sent by itself; why it was not made said here (D-818). */
export function MorningStep({ words, refusal, making, onChoose }: {
  words: RoutineWords; refusal: string | null; making: boolean; onChoose: (n: 1 | 2 | 3) => void
}) {
  return (
    <>
      <p className={styles.line}>{words.morning.ask}</p>
      {refusal === null ? null : <p className={styles.faint} role="status" data-routine-morning-refused>{refusal}</p>}
      <Choices choices={[{ n: 1, label: making ? words.morning.making : words.morning.make }, { n: 2, label: words.morning.skip }]} disabled={making} onChoose={onChoose} />
    </>
  )
}

/** Step 4: an empty, calm screen and the minutes left — no colour, no motion of its own (law 1, §1). */
export function SilenceStep({ words, left, saving, onChoose }: { words: RoutineWords; left: string; saving: boolean; onChoose: (n: 1 | 2 | 3) => void }) {
  return (
    <>
      <p className={styles.line}>{words.silence.ask}</p>
      <p className={`${styles.countdown} tabular`} dir="ltr" data-routine-silence>{left}</p>
      <Choices choices={[{ n: 2, label: words.silence.skip }]} disabled={saving} onChoose={onChoose} />
    </>
  )
}
