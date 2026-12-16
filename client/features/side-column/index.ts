/**
 * **The side column's door** (FIELD-3, D-636; C11, opened by GUARD-BOX-1, D-1141): what another feature may use of it —
 * a box's chrome and its remembered fold, the column, and the one measure of its room; and the start column before the
 * day with its own measure (GUARD-BOX-1 C5, D-1143 — CLOCK-1's place too); and the three columns' choice he makes —
 * its state for the app's one column, its context, the day's control and the strips (COL-HIDE-1, D-1206).
 */
export { ColumnHead, ColumnStrips } from './ColumnControls.tsx'
export { DayColumnsContext, useDayColumns } from './dayColumnsContext.ts'
export { readOpen, writeOpen } from './foldMemory.ts'
export { SideBox } from './SideBox.tsx'
export { SideColumn } from './SideColumn.tsx'
export { StartColumn } from './StartColumn.tsx'
export { useSideColumnFits } from './useSideColumnFits.ts'
export { useStartColumnFits } from './useStartColumnFits.ts'
export { useDayColumnsState } from './useDayColumnsState.ts'
