import { formatScaled, parseDecimalToScaled } from '../../../../shared/price.ts'
import { DEFAULT_GUARD_SETTINGS, GUARD_BOUNDS, GuardSettingsSchema, type GuardSettings, type PropBasis } from '../../../../shared/schemas/guard-settings.ts'
import { PERCENT_STEP, type StepSpec } from '../../../design/index.ts'

/**
 * **The live guard's thresholds, between what he types and what is stored** (5L-A-2). Pure, and validation only: no
 * rule lives here. The fields are text for CLAUDE.md rule 1's reason — a number input hands back a float — and an
 * empty box is a real answer: that rule is off.
 *
 * **The ranges are the schema's, never repeated here.** What is typed is read into whole numbers, and
 * `GuardSettingsSchema` — the one the route validates by and the table CHECKs by name — says which of them it will
 * not take. So a range widened in the schema widens here by itself.
 */
export interface GuardSettingsTexts {
  noStopSeconds: string
  revengeMinutes: string
  drawdownMax: string
  maxTrades: string
  allowedFrom: string
  allowedTo: string
  /** The daily risk budget and the profit lock's two percentages (5L-B1), and when the broker's day ends. */
  budget: string
  lockTrigger: string
  lockLevel: string
  rollover: string
  /** The most adds one pyramid may have (5L-B2). */
  maxAdds: string
  /** The size's weights (CTX-1, D-560), typed as he says them: `0.75`. Never empty — a weight is always a number. */
  ctxWith: string
  ctxRange: string
  ctxAgainst: string
  newsWeight: string
  /** The prop firm's two limits (PROP-1, D-644) — percentages, empty is off — and what they are of: a choice, not a box. */
  propOpenRisk: string
  propFloating: string
  propBasis: PropBasis
}

/** Which boxes refused — `hours` for the pair as a whole (one end only, or both ends the same). */
export type GuardSettingsRefusals = Partial<Record<Box | 'hours', true>>

export type GuardSettingsParse = { ok: true; settings: GuardSettings } | { ok: false; refused: GuardSettingsRefusals }

/**
 * The thresholds — every setting that is a box. The one switch, automatic recording, is a tick and is handed in beside
 * them; the prop limits' basis is a choice, carried through as it was chosen.
 */
type Threshold = Exclude<keyof GuardSettings, 'auto_record' | 'prop_basis'>
export type Box = Exclude<keyof GuardSettingsTexts, 'propBasis'>

const BOX_OF: Record<Threshold, Box> = {
  no_stop_seconds: 'noStopSeconds',
  revenge_minutes: 'revengeMinutes',
  drawdown_max_bp: 'drawdownMax',
  max_trades_per_day: 'maxTrades',
  allowed_from_minute: 'allowedFrom',
  allowed_to_minute: 'allowedTo',
  budget_bp: 'budget',
  lock_trigger_bp: 'lockTrigger',
  lock_level_bp: 'lockLevel',
  rollover_minute: 'rollover',
  max_adds: 'maxAdds',
  ctx_with_bp: 'ctxWith',
  ctx_range_bp: 'ctxRange',
  ctx_against_bp: 'ctxAgainst',
  news_weight_bp: 'newsWeight',
  prop_open_risk_max_bp: 'propOpenRisk',
  prop_floating_loss_max_bp: 'propFloating',
}

/**
 * **The step buttons of each box that holds a count or a percentage** (UX-3 item 2). The least and the most are the
 * schema's own (`GUARD_BOUNDS`), and an empty box starts from his current rule (`DEFAULT_GUARD_SETTINGS`) — neither is
 * a second copy. The three clock boxes have none: a time has no one natural step.
 */
function stepOf(field: keyof typeof GUARD_BOUNDS, unit: 'whole' | 'percent'): StepSpec {
  const { min, max } = GUARD_BOUNDS[field]
  return { scale: unit === 'whole' ? 1 : 100, step: unit === 'whole' ? 1 : PERCENT_STEP, min, max, start: DEFAULT_GUARD_SETTINGS[field] ?? min }
}

/** A weight's box steps in hundredths of the weight — 0.05 a press — between the schema's own 0 and 1.00. */
type WeightField = 'ctx_with_bp' | 'ctx_range_bp' | 'ctx_against_bp' | 'news_weight_bp'
const BP_PER_HUNDREDTH = 100
function weightStepOf(field: WeightField): StepSpec {
  const { min, max } = GUARD_BOUNDS[field]
  return { scale: 100, step: 5, min: Math.floor(min / BP_PER_HUNDREDTH), max: Math.floor(max / BP_PER_HUNDREDTH), start: Math.floor(DEFAULT_GUARD_SETTINGS[field] / BP_PER_HUNDREDTH) }
}

export const STEP_OF: Partial<Record<Box, StepSpec>> = {
  noStopSeconds: stepOf('no_stop_seconds', 'whole'),
  revengeMinutes: stepOf('revenge_minutes', 'whole'),
  drawdownMax: stepOf('drawdown_max_bp', 'percent'),
  maxTrades: stepOf('max_trades_per_day', 'whole'),
  budget: stepOf('budget_bp', 'percent'),
  lockTrigger: stepOf('lock_trigger_bp', 'percent'),
  lockLevel: stepOf('lock_level_bp', 'percent'),
  maxAdds: stepOf('max_adds', 'whole'),
  ctxWith: weightStepOf('ctx_with_bp'),
  ctxRange: weightStepOf('ctx_range_bp'),
  ctxAgainst: weightStepOf('ctx_against_bp'),
  newsWeight: weightStepOf('news_weight_bp'),
  propOpenRisk: stepOf('prop_open_risk_max_bp', 'percent'),
  propFloating: stepOf('prop_floating_loss_max_bp', 'percent'),
}

const pad = (value: number): string => String(value).padStart(2, '0')
const clockOf = (minute: number | null): string => (minute === null ? '' : `${pad(Math.trunc(minute / 60))}:${pad(minute % 60)}`)
const countOf = (value: number | null): string => (value === null ? '' : String(value))
const percentOf = (bp: number | null): string => (bp === null ? '' : formatScaled(bp, 100))
/** `7500` → `0.75`. A weight finer than a hundredth (a v2 suggestion) shows floored: what is saved is what is shown. */
export const weightOf = (bp: number): string => formatScaled(Math.floor(bp / BP_PER_HUNDREDTH), 100)

export function textsOf(settings: GuardSettings): GuardSettingsTexts {
  return {
    noStopSeconds: countOf(settings.no_stop_seconds),
    revengeMinutes: countOf(settings.revenge_minutes),
    drawdownMax: percentOf(settings.drawdown_max_bp),
    maxTrades: countOf(settings.max_trades_per_day),
    allowedFrom: clockOf(settings.allowed_from_minute),
    allowedTo: clockOf(settings.allowed_to_minute),
    budget: percentOf(settings.budget_bp),
    lockTrigger: percentOf(settings.lock_trigger_bp),
    lockLevel: percentOf(settings.lock_level_bp),
    rollover: clockOf(settings.rollover_minute),
    maxAdds: countOf(settings.max_adds),
    ctxWith: weightOf(settings.ctx_with_bp),
    ctxRange: weightOf(settings.ctx_range_bp),
    ctxAgainst: weightOf(settings.ctx_against_bp),
    newsWeight: weightOf(settings.news_weight_bp),
    propOpenRisk: percentOf(settings.prop_open_risk_max_bp),
    propFloating: percentOf(settings.prop_floating_loss_max_bp),
    propBasis: settings.prop_basis,
  }
}

/** `null` for an empty box, `undefined` for one that is not what the box holds. */
type Read = number | null | undefined

function readWhole(text: string): Read {
  const trimmed = text.trim()
  if (trimmed === '') return null
  return /^[0-9]{1,6}$/.test(trimmed) ? Number(trimmed) : undefined
}

function readPercent(text: string): Read {
  if (text.trim() === '') return null
  try {
    return parseDecimalToScaled(text.trim(), 100, 'threshold')
  } catch {
    return undefined
  }
}

/** `0.75` → 7500 bp. An empty box is no answer here: a weight is never off, so it is refused, not read as null. */
function readWeight(text: string): Read {
  if (text.trim() === '') return undefined
  try {
    return parseDecimalToScaled(text.trim(), 100, 'weight') * BP_PER_HUNDREDTH
  } catch {
    return undefined
  }
}

/** `9:05`, `09:05`, `23:59` — a time of a day, as its minute: his own for the hours, the broker's for its day's end. */
function readClock(text: string): Read {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const match = /^([0-9]{1,2}):([0-9]{2})$/.exec(trimmed)
  if (match === null) return undefined
  const [hours, minutes] = [Number(match[1]), Number(match[2])]
  return hours <= 23 && minutes <= 59 ? hours * 60 + minutes : undefined
}

export function parseGuardSettings(texts: GuardSettingsTexts, autoRecord: boolean): GuardSettingsParse {
  const read: Record<Threshold, Read> = {
    no_stop_seconds: readWhole(texts.noStopSeconds),
    revenge_minutes: readWhole(texts.revengeMinutes),
    drawdown_max_bp: readPercent(texts.drawdownMax),
    max_trades_per_day: readWhole(texts.maxTrades),
    allowed_from_minute: readClock(texts.allowedFrom),
    allowed_to_minute: readClock(texts.allowedTo),
    budget_bp: readPercent(texts.budget),
    lock_trigger_bp: readPercent(texts.lockTrigger),
    lock_level_bp: readPercent(texts.lockLevel),
    rollover_minute: readClock(texts.rollover),
    max_adds: readWhole(texts.maxAdds),
    ctx_with_bp: readWeight(texts.ctxWith),
    ctx_range_bp: readWeight(texts.ctxRange),
    ctx_against_bp: readWeight(texts.ctxAgainst),
    news_weight_bp: readWeight(texts.newsWeight),
    prop_open_risk_max_bp: readPercent(texts.propOpenRisk),
    prop_floating_loss_max_bp: readPercent(texts.propFloating),
  }
  // Every refusal is collected, so a form with two bad boxes marks both.
  const refused: GuardSettingsRefusals = {}
  const fields = Object.keys(read) as Threshold[]
  for (const field of fields) if (read[field] === undefined) refused[BOX_OF[field]] = true

  const candidate = { ...Object.fromEntries(fields.map((field) => [field, read[field] ?? null])), auto_record: autoRecord ? 1 : 0, prop_basis: texts.propBasis }
  const checked = GuardSettingsSchema.safeParse(candidate)
  if (!checked.success) {
    for (const issue of checked.error.issues) {
      const field = issue.path[0]
      // An issue with no field is the hours pair's: one end without the other, or the two ends the same. The profit
      // lock's pair names its level (`guard-settings.ts`), so a trigger with no level is marked at the level's box.
      // A lock box that could not be read was handed on as empty, so the pair's complaint is only its echo: skipped.
      if (issue.code === 'custom' && field === 'lock_level_bp' && (read.lock_trigger_bp === undefined || read.lock_level_bp === undefined)) continue
      if (typeof field === 'string' && field in BOX_OF) refused[BOX_OF[field as Threshold]] = true
      else if (refused.allowedFrom !== true && refused.allowedTo !== true) refused.hours = true
    }
  }
  return checked.success && Object.keys(refused).length === 0 ? { ok: true, settings: checked.data } : { ok: false, refused }
}
