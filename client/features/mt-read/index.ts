/**
 * **The last read from MetaTrader's door** (GUARD-BOX-1 C5, a new core feature; D-1143): the day's one memory of the
 * guard's last read (`MtReadScope`, held by the day's guard read), the box for the start column, and the line the guard's
 * now draws where that column is not. It imports nothing of the live guard: the guard hands it the status, and its own
 * short words for a guard that is not reading this account arrive as `MtReadBox`'s `quiet`. The faint line's time reads
 * the same read's state here (`useReadMark`, D-1145).
 */
export { NotCurrentMark, notCurrent, useReadMark } from './FaintRead.tsx'
export { MtReadBox } from './MtReadBox.tsx'
export { MtReadLine } from './MtReadLine.tsx'
export { MtReadScope } from './MtReadScope.tsx'
export type { ReadMark } from './ReadParts.tsx'
/** The page's ONE freshness of the guard's read — a #trade's live sign reads it, never a clock of its own (UX-13 item 3, D-1165). */
export { useMtRead } from './MtReadScope.tsx'
export type { ReadState } from './freshness.ts'
