/**
 * **The live guard's door** (C11, opened by GUARD-BOX-1, D-1141): what another feature may use of it — the guard's now as
 * a box of the side column (`GuardBox`, today only), and the guard in two words for a box that stands apart from it
 * (`GuardWord`, «آخرین خواندن از متاتریدر»'s quiet state, D-1143).
 */
export { GuardBox } from './GuardBox.tsx'
export { GuardWord } from './GuardWord.tsx'
/** The day panel's one read of the guard — «کارنامهٔ روز» reads today's open positions from it (DAY-STATS-1, D-1158). */
export { todaysStatus, useDayGuard } from './dayGuard.tsx'
/** A new plan's ceiling as the guard says it, for the plan form and the sizes the app proposes (SIZE-CEIL-1, D-1255). */
export { ceilingRead, lotsUnderCeiling, todaysCeiling, type CeilingRead } from './ceilingRead.ts'
