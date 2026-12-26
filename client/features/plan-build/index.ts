/** «ساخت پلن» (PLAN-3, D-836 …) — what another feature may use: the panel's lots, the rule's grade, and the inputs they are read from. */
export { panelLots, ruleNow, type BuildInputs } from './buildSeed.ts'
export { readBuildInputs } from './api.ts'
/** The plan form's own parts (FAST-PLAN-1, D-1210): what «ساخت #plan» derived, the 1R target, the labels and their namer. */
export { PlanBuildFields, priceNotesOf, SourceLabel, useNamer } from './PlanBuildParts.tsx'
export { useNewPlanCeiling, type Ceiling, type CeilingRead } from './newPlanCeiling.ts'
export { usePlanBuildForm } from './usePlanBuildForm.ts'
export { useOneRTarget } from './useOneRTarget.tsx'
