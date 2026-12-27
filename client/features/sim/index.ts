/**
 * **The simulator's one door on the client, for the window's frame** (SCAN-2_PLAN §5.2, D-1260) — `App.tsx` draws the clock's bar,
 * says the simulator's title and asks which page it is, through this file alone: three core→module edges are one. The other
 * features' own edges to files of this folder are the recorded debt they were (`imports.baseline.json`).
 */
export { SIM_WORDS } from './locale/index.ts'
export { isSim } from './simClock.ts'
export { TransportBar } from './TransportBar.tsx'
