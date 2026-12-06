/**
 * **The broker clock's door** (CLOCK-1 C1, D-1166; C11): the one-time notice that the broker's clock moved (23B-4), the
 * read that answers it with the account's broker clock now, and the offset as he reads it on the broker's screens.
 */
export { readClockNotice, type ClockNoticeAnswer } from './api.ts'
export { ClockNotice } from './ClockNotice.tsx'
export { formatOffset } from './offset.ts'
