/**
 * **The guard's two folds, each remembered per browser under its own key** (GUARD-BOX-1, D-1141) — here, in a file of
 * no component, so a spec reads the same keys the page writes.
 */

/** The side box's (UI_DESIGN_SYSTEM §4 «SideColumn box»): open unless it says `folded`, as every box of the column. */
export const GUARD_BOX_OPEN_KEY = 'hamrah.guardBox'

/** «وضعیت روز»'s faint line's disclosure: folded unless it says `open`, so folded on a fresh browser. */
export const GUARD_NOW_OPEN_KEY = 'hamrah.guardNow'
