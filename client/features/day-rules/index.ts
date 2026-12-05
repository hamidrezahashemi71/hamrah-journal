/**
 * **The day rules' door** (C11): what another feature may use of them — the balance veil (G8, D-667) and its «••••».
 * Opened by UX-11 item 17 (D-1065), whose plan line hides its trade's net as the trade's own card does. Older importers
 * still reach past it; the import ratchet records them and lets none be added.
 */
export { useBalanceVeil } from './dayRules.ts'
export { Veiled } from './Veiled.tsx'
/** The «••••» itself, for a figure that is text before it is drawn (STATS-HIDE-1's cap tiles and equity axis, D-1150). */
export { VEIL } from './veil.ts'
/** A page that draws one account's money reads that account's rules, and offers its eye (D-1144). */
export { AccountRules } from './AccountRules.tsx'
export { VeilEye } from './VeilEye.tsx'
/** A page's own hide of its money, and its eye — «آمار»'s (STATS-EYE-1, D-1156): never more shown than the rule allows. */
export { PageMoneyScope } from './PageMoneyScope.tsx'
export { PageEye } from './PageEye.tsx'
export type { PageMoney } from './dayRules.ts'
/** Today's rules as read, and the event that has them read again — for «مکث» (PAUSE-1, D-1122), a pause's one state. */
export { useDayRules } from './dayRules.ts'
export { DAY_RULES_CHANGED } from './api.ts'
