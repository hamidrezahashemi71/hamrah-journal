/**
 * **The `scan` module's one door on the client** (SCAN-1 commit 5, D-1195; C11): Settings → «حساب» draws its switches through
 * this file alone (`client/features/settings/blockViews.tsx` → here, Q2 = A), and the day's page its «پلن از چت» (`DayPanel.tsx` →
 * here, SCAN-2 rev B's Q2 = A; D-1267): the client's two core→module edges into it.
 */
export { ScanBlock } from './ScanBlock.tsx'
export { DayDoors } from './paste/DayDoors.tsx'
export { PlanDoorsBlock } from './doors/PlanDoorsBlock.tsx'
