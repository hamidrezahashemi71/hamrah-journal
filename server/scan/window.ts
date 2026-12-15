import { closedOf, formingOf, JUMP_S, MINUTE_S, mergeWindow, sameOverRange, SETTLE_MIN_MS, settledOf, windowStartOf, type FullRead, type ScanBar } from '../../shared/scan/bars.ts'

/**
 * **One login's and symbol's M1 window, held between looks** (SCAN-1 commit 4, D-1194; the plan's §4.3) — pure: every rule
 * of which read comes next and what an answer does to the window is a function of its arguments. The listener keeps one
 * per (login, symbol) in memory and does the reading and the writing.
 */
export interface ScanWindow {
  readonly brokerDay: string
  /** The closed bars held — what the file holds once written. */
  readonly held: readonly ScanBar[]
  /** What the bars file holds now; null while unknown (a file left by an earlier run that this run has not written). */
  readonly onDisk: readonly ScanBar[] | null
  readonly state: 'WHOLE' | 'SETTLING'
  /** A full read waiting for its second (D-878): settled when one 60–119 s later agrees over its range. */
  readonly first: FullRead | null
  readonly lastLookMs: number | null
  readonly lastFullMs: number | null
  /** The last small read could not be merged: the next look reads it all again. */
  readonly moved: boolean
  /** The look before was not a watching one: the next read is full, and settles anew. */
  readonly returned: boolean
  /** When the bars were last read whole and accepted; null before. */
  readonly readAtMs: number | null
  /** The last rewrite of the file was refused (a reader held it): the disk still holds `onDisk`. */
  readonly writeRefused: boolean
}

export const HOUR_MS = 3_600_000
/** A small read starts this many bars before the last one held — the overlap compared both ways. */
export const OVERLAP_BARS = 10
/** Reads end two minutes past the broker's minute now: the forming bar is in the answer whatever the clocks' residual. */
const AHEAD_S = 2 * MINUTE_S

export interface LookAt {
  readonly nowMs: number
  /** The broker's wall clock now, as MetaTrader encodes it. */
  readonly brokerNow: number
  readonly brokerDay: string
}

export interface ReadPlan {
  readonly full: boolean
  /** A full read that begins a D-878 pair: the window is SETTLING until a second agrees. */
  readonly settles: boolean
  readonly from: number
  readonly to: number
}

/** A window no look has filled yet: a full read first, whatever is on disk. */
export function freshWindow(brokerDay: string, onDisk: readonly ScanBar[] | null): ScanWindow {
  return { brokerDay, held: [], onDisk, state: 'SETTLING', first: null, lastLookMs: null, lastFullMs: null, moved: false, returned: true, readAtMs: null, writeRefused: false }
}

/** The second read of a pair waits for 60 s after the first came back: the look is put off to a later tick, never early. */
export function waitsToSettle(window: ScanWindow, nowMs: number): boolean {
  return window.first !== null && nowMs - window.first.atMs < SETTLE_MIN_MS
}

/**
 * **The next read**: FULL — from 00:00 of the previous market day — at the first look, on return from a non-watching look,
 * at the broker day's turn, after a gap of more than three minutes, after a moved overlap, with nothing held, while SETTLING
 * with no pair begun (a pair's second that failed: a new pair begins, so the window is never left SETTLING all day), every
 * hour, and as a pair's second; else SMALL, from ten bars before the last held. Each ends two minutes past the broker's minute.
 */
export function planRead(window: ScanWindow, at: LookAt): ReadPlan {
  const to = Math.floor(at.brokerNow / MINUTE_S) * MINUTE_S + AHEAD_S
  const last = window.held.at(-1)
  const gap = window.lastLookMs === null || at.nowMs - window.lastLookMs > JUMP_S * 1000
  const unsettled = window.state === 'SETTLING' && window.first === null
  const settles = window.returned || window.moved || gap || window.brokerDay !== at.brokerDay || last === undefined || unsettled
  const second = window.first !== null
  const hourly = window.lastFullMs === null || at.nowMs - window.lastFullMs >= HOUR_MS
  if (settles || second || hourly) return { full: true, settles, from: windowStartOf(at.brokerDay), to }
  return { full: false, settles: false, from: last.time - OVERLAP_BARS * MINUTE_S, to }
}

/** What a bracketed read gave: its bars (all of them, the forming one last) and when it came back — or nothing. */
export type ReadAnswer = { readonly ok: true; readonly bars: readonly ScanBar[]; readonly atMs: number } | { readonly ok: false }

export interface Applied {
  readonly window: ScanWindow
  /** The minute now forming — never a row of the file. Null when the read gave nothing. */
  readonly forming: ScanBar | null
}

/**
 * **An answer into the window.** Nothing read: the window stands, and a pair's first is forgotten. A full read: its closed
 * bars are the window; it settles the pair it completes, begins a pair when it `settles`, and otherwise (the hourly read,
 * a pair's second that disagreed) keeps the state only if it agrees with what was held. A small read: merged, or "moved" —
 * nothing merged, and the next look reads it all again.
 */
export function applyRead(window: ScanWindow, plan: ReadPlan, answer: ReadAnswer, at: LookAt): Applied {
  const looked = { ...window, brokerDay: at.brokerDay, lastLookMs: at.nowMs }
  if (!answer.ok) return { window: { ...looked, first: null }, forming: null }
  const read = { ...looked, readAtMs: answer.atMs }
  const start = windowStartOf(at.brokerDay)
  const closed = closedOf(answer.bars, at.brokerNow).filter((bar) => bar.time >= start)
  const forming = formingOf(answer.bars)
  if (!plan.full) {
    const merged = mergeWindow(window.held, closed, start)
    if (merged.state === 'moved') return { window: { ...read, moved: true }, forming }
    return { window: { ...read, held: merged.bars }, forming }
  }
  const full: FullRead = { atMs: answer.atMs, closed }
  const base = { ...read, held: closed, lastFullMs: at.nowMs, moved: false, returned: false }
  if (window.first !== null && settledOf(window.first, full)) return { window: { ...base, state: 'WHOLE', first: null }, forming }
  if (plan.settles || window.first !== null) return { window: { ...base, state: 'SETTLING', first: full }, forming }
  const agrees = sameOverRange(window.held.filter((bar) => bar.time >= start), closed)
  return { window: agrees ? { ...base, first: null } : { ...base, state: 'SETTLING', first: full }, forming }
}

/** A look that was not a watching one, or of another login: the pair is forgotten, and the next read is full. */
export function notWatched(window: ScanWindow): ScanWindow {
  return { ...window, first: null, returned: true }
}

/** Whether the file must be written: what is held is not what is on disk (or the disk is unknown). */
export function diskDiffers(window: ScanWindow): boolean {
  const disk = window.onDisk
  if (disk === null || disk.length !== window.held.length) return true
  return window.held.some((bar, index) => {
    const other = disk[index]
    return other === undefined || other.time !== bar.time || other.open !== bar.open || other.high !== bar.high || other.low !== bar.low || other.close !== bar.close
  })
}

/** The rename went through: the disk holds the window now. */
export function written(window: ScanWindow): ScanWindow {
  return { ...window, onDisk: window.held, writeRefused: false }
}

/** The rename was refused: the disk holds what it held, and the state says so. */
export function refused(window: ScanWindow): ScanWindow {
  return { ...window, writeRefused: true }
}
