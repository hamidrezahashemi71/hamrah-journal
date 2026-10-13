import { isValidElement, type ReactNode } from 'react'

/**
 * **Consecutive repeats of one alert, shown as one row** (PLAN-1 item 9, owner's instruction 2026-10-13). Pure, and
 * **display only**.
 *
 * On FeneFX, 2026-10-12, R13a fired at 22:21, 22:22, 22:23, 22:24 and 22:25 with one sentence: his stops did not yet
 * keep the lock's level. Five rows saying one thing push the day's other alerts off the screen. Shown instead as
 * `22:21–22:25 · R13a ×5` and the sentence once — expandable to the five rows, each still there with its own minute.
 *
 * ## What is never changed
 *
 * **Nothing in the event log is deleted or merged**: `alert_events` is append-only, and this reads the day's rows and
 * writes nothing. The day summary's count (R18) is the log's own row count and stays five. The strip's own rows are
 * all still in the page, inside the group.
 *
 * ## What counts as a repeat
 *
 * The same rule, the same level, and **the same words on screen** — the sentence and the notes after it, as rendered.
 * Compared as rendered text rather than as the stored figures, because that is what "the same message" means to the
 * person reading it: R13a's `secured_minor` moves a little every minute while its sentence, which names only the
 * lock's level, does not. And a rule whose sentence does change — R3's "no stop for 2 min", then 3 — is not a repeat,
 * and stays a row per firing.
 *
 * **Consecutive only.** Two R13a rows with an R16 between them are two facts about two moments, and the R16 is not
 * moved. **An alert that did not reach his phone is never folded away** (`standsAlone`): it is the one row with
 * something he must know that no other row says, so it ends a run and begins none.
 */

/** What a row is compared by, and whether it may be folded into a run at all. */
export interface RepeatKey {
  /** Equal for two rows that say the same thing. */
  readonly same: string
  /** True for a row that must stay visible by itself — an alert that did not reach his phone. */
  readonly standsAlone: boolean
}

/** The rows as runs: each run is one row, or several consecutive rows that say the same thing. Order is kept. */
export function collapseRepeats<Row>(rows: readonly Row[], keyOf: (row: Row) => RepeatKey): Row[][] {
  const runs: Row[][] = []
  let previous: RepeatKey | null = null
  for (const row of rows) {
    const key = keyOf(row)
    const run = runs.at(-1)
    if (run !== undefined && previous !== null && !key.standsAlone && !previous.standsAlone && key.same === previous.same) run.push(row)
    else runs.push([row])
    previous = key
  }
  return runs
}

/**
 * A sentence as the text a person reads — a locale's sentence is a string, or a fragment of strings and `<bdi>`
 * figures (`isolate.ts`). What is not text (null, a boolean) is nothing. Used to compare two sentences, never to
 * show one.
 */
export function textOfNode(node: ReactNode): string {
  if (typeof node === 'string') return node
  if (typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map((child: ReactNode) => textOfNode(child)).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOfNode(node.props.children)
  return ''
}

/** The parts that make two rows the same thing said twice, as one string. A part can hold any character but this one. */
export const sameAs = (...parts: readonly (string | number)[]): string => parts.join('\u0001')
