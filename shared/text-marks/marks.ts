import { z } from 'zod'

/**
 * **His marks on a card's text — size, colour, bold** (READ-1, owner's ruling (a) of 2026-11-02 14:51: "formatting
 * PERSISTS — stored markup on the card, visible in the feed and in exports too"; migration 0058).
 *
 * Stored beside the text, never inside it: `body` stays plain, so every reader of it — the has-reason check, the folded
 * line, a reminder's first line, the scenario parser, a copy, the history — reads what he typed, and only the three that
 * draw text (the feed, the read screen, `day.md`) read the marks. Each mark is a run of the body — UTF-16 offsets, as a
 * browser's selection gives them — carrying at least one style; the list is sorted and its runs never overlap, so one
 * character has one style. Three controls and nothing else: the fence keeps "rich-text editor" out (SPEC §2).
 */
export const MARK_SIZES = ['small', 'large'] as const
export const MARK_TONES = ['amber', 'olive', 'rust'] as const
export type MarkSize = (typeof MARK_SIZES)[number]
export type MarkTone = (typeof MARK_TONES)[number]

export const MarkSchema = z
  .strictObject({
    start: z.int().nonnegative(),
    end: z.int().positive(),
    bold: z.literal(true).optional(),
    size: z.enum(MARK_SIZES).optional(),
    tone: z.enum(MARK_TONES).optional(),
  })
  .refine((mark) => mark.end > mark.start, { message: 'a mark covers at least one character' })
  .refine((mark) => mark.bold === true || mark.size !== undefined || mark.tone !== undefined, { message: 'a mark carries a style' })

export const MarksSchema = z.array(MarkSchema).refine((marks) => marks.every((mark, index) => index === 0 || (marks[index - 1]?.end ?? 0) <= mark.start), {
  message: 'marks are in order and never overlap',
})

export type Mark = z.infer<typeof MarkSchema>
export type Marks = readonly Mark[]
export interface Style {
  readonly bold?: true
  readonly size?: MarkSize
  readonly tone?: MarkTone
}

const isHigh = (code: number): boolean => code >= 0xd800 && code <= 0xdbff
/** Whether an offset falls between the two halves of one character (an emoji, a rare script's letter). */
const splits = (text: string, offset: number): boolean => offset > 0 && offset < text.length && isHigh(text.charCodeAt(offset - 1))

/** Why these marks do not fit this text — or null. Held by `CardSchema` on every write and every backup. */
export function marksMisfit(text: string, marks: Marks | null): string | null {
  if (marks === null) return null
  const outside = marks.find((mark) => mark.end > text.length)
  if (outside !== undefined) return `a mark runs to ${String(outside.end)}, past the text's ${String(text.length)}`
  if (marks.some((mark) => splits(text, mark.start) || splits(text, mark.end))) return 'a mark cuts a character in two'
  return null
}

/** One run of the text and its style; runs with no style are not stored. */
export interface Run {
  readonly start: number
  readonly end: number
  readonly style: Style
}

const sameStyle = (a: Style, b: Style): boolean => a.bold === b.bold && a.size === b.size && a.tone === b.tone
const styled = (style: Style): boolean => style.bold === true || style.size !== undefined || style.tone !== undefined

/** Sorted, merged where two touching runs share a style, the unstyled dropped — the stored shape (and the editor's, NOTE-1A). */
export function normal(runs: readonly Run[]): Mark[] {
  const out: Run[] = []
  for (const run of [...runs].sort((a, b) => a.start - b.start)) {
    if (run.end <= run.start || !styled(run.style)) continue
    const last = out.at(-1)
    if (last !== undefined && last.end === run.start && sameStyle(last.style, run.style)) out[out.length - 1] = { ...last, end: run.end }
    else out.push(run)
  }
  return out.map(({ start, end, style }) => ({ start, end, ...style }))
}

/** A mark's style with no key it does not set — so two styles compare, and a stored mark never carries an empty key. */
const styleOf = (mark: Mark): Style => ({
  ...(mark.bold === true ? { bold: true as const } : {}), ...(mark.size === undefined ? {} : { size: mark.size }), ...(mark.tone === undefined ? {} : { tone: mark.tone }),
})
const runsOf = (marks: Marks): Run[] => marks.map((mark) => ({ start: mark.start, end: mark.end, style: styleOf(mark) }))

/** One press of the bar: bold on or off, a size (normal clears it), a tone (none clears it). */
export type MarkChange = { readonly bold: boolean } | { readonly size: MarkSize | 'normal' } | { readonly tone: MarkTone | 'none' }

function changed(style: Style, change: MarkChange): Style {
  const { bold, size, tone } = style
  if ('bold' in change) return { ...(change.bold ? { bold: true } : {}), ...(size === undefined ? {} : { size }), ...(tone === undefined ? {} : { tone }) }
  if ('size' in change) return { ...(bold === undefined ? {} : { bold }), ...(change.size === 'normal' ? {} : { size: change.size }), ...(tone === undefined ? {} : { tone }) }
  return { ...(bold === undefined ? {} : { bold }), ...(size === undefined ? {} : { size }), ...(change.tone === 'none' ? {} : { tone: change.tone }) }
}

/** **A press on a selection**: the selected run takes the change, every other character keeps its style. */
export function applyMark(marks: Marks, range: { readonly start: number; readonly end: number }, change: MarkChange): Mark[] {
  if (range.end <= range.start) return normal(runsOf(marks))
  const cuts = [...new Set([range.start, range.end, ...marks.flatMap((mark) => [mark.start, mark.end])])].sort((a, b) => a - b)
  const runs: Run[] = []
  for (const [index, start] of cuts.entries()) {
    const end = cuts[index + 1]
    if (end === undefined) break
    const mark = marks.find((one) => one.start <= start && end <= one.end)
    const style: Style = mark === undefined ? {} : runsOf([mark])[0]?.style ?? {}
    runs.push({ start, end, style: start >= range.start && end <= range.end ? changed(style, change) : style })
  }
  return normal(runs)
}

/** Whether every character of the selection is bold — the bar's bold is then pressed, and a press takes it off. */
export function allBold(marks: Marks, range: { readonly start: number; readonly end: number }): boolean {
  if (range.end <= range.start) return false
  let at = range.start
  for (const mark of marks) {
    if (mark.end <= at || mark.bold !== true) continue
    if (mark.start > at) return false
    at = mark.end
    if (at >= range.end) return true
  }
  return false
}

/**
 * **His marks after an edit of the text** — the edit is what lies between the longest common start and end of the two
 * texts (never cutting a character in two). A mark before it stays, a mark after it moves by what the edit added or
 * took, and what the edit covered loses its style: the form edits plain text, and he never saw marks there to keep.
 */
export function remapMarks(before: string, after: string, marks: Marks | null): Mark[] | null {
  if (marks === null || marks.length === 0) return null
  if (before === after) return [...marks]
  let head = 0
  while (head < before.length && head < after.length && before.charCodeAt(head) === after.charCodeAt(head)) head += 1
  if (splits(before, head) || splits(after, head)) head -= 1
  let tail = 0
  while (tail < before.length - head && tail < after.length - head && before.charCodeAt(before.length - 1 - tail) === after.charCodeAt(after.length - 1 - tail)) tail += 1
  if (splits(before, before.length - tail) || splits(after, after.length - tail)) tail -= 1
  const [oldEnd, shift] = [before.length - tail, after.length - before.length]
  const runs = runsOf(marks).flatMap((run) => [
    ...(run.start < head ? [{ ...run, end: Math.min(run.end, head) }] : []),
    ...(run.end > oldEnd ? [{ ...run, start: Math.max(run.start, oldEnd) + shift, end: run.end + shift }] : []),
  ])
  const kept = normal(runs)
  return kept.length === 0 ? null : kept
}

/** The marks that fall inside the first `length` characters — what a view drawing a prefix of the body draws. */
export function marksWithin(marks: Marks | null, length: number): Mark[] {
  return (marks ?? []).flatMap((mark) => (mark.start >= length ? [] : [{ ...mark, end: Math.min(mark.end, length) }]))
}

/** The text in runs, each with its style (none for an unmarked run) — what every drawer of marks walks. */
export function segmentsOf(text: string, marks: Marks | null): { readonly text: string; readonly style: Style }[] {
  const out: { text: string; style: Style }[] = []
  let at = 0
  for (const mark of marksWithin(marks, text.length)) {
    if (mark.start > at) out.push({ text: text.slice(at, mark.start), style: {} })
    out.push({ text: text.slice(mark.start, mark.end), style: styleOf(mark) })
    at = mark.end
  }
  if (at < text.length) out.push({ text: text.slice(at), style: {} })
  return out
}
