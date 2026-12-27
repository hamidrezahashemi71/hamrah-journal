import { describe, expect, it } from 'vitest'

import { AiKeyInputSchema } from '../../../shared/ai/key.ts'
import { UpdateAccountInputSchema } from '../../../shared/schemas/account.ts'
import { GuardSettingsSchema } from '../../../shared/schemas/guard-settings.ts'
import { TelegramPrefsInputSchema } from '../../../shared/schemas/telegram-prefs.ts'
import { TelegramSettingsInputSchema } from '../../../shared/schemas/telegram-settings.ts'
import { SimSettingsSchema } from '../../../shared/sim/engine.ts'
import { TipSettingsSchema } from '../../../shared/schemas/tip-settings.ts'
import { PlanChartSettingsSchema } from '../../../shared/schemas/plan-chart-settings.ts'
import { VoiceSettingsSchema } from '../../../shared/schemas/voice-settings.ts'
import { PlanDoorSwitchesSchema } from '../../../shared/schemas/plan-doors.ts'
import { ScanAccountSchema } from '../../../shared/schemas/scan-account.ts'
import { RiskFrameSchema } from '../../../shared/schemas/risk-frame.ts'
import { CATEGORY_IDS } from './categories.ts'
import { BLOCK_IDS, BLOCKS, blocksOf } from './registry.ts'

/**
 * **Every existing setting lands in exactly one category** (UX-6B, D-819). The list of what exists is read from the
 * schemas that store it — the guard's row, the account, Telegram's file and its prefs, the AI key, the simulator — so a
 * field added to any of them is red here until a block names it. What has no schema (this browser's choices, the
 * lists he keeps, the executor's token) is named below, once.
 */
const keysOf = (store: string, shape: object): string[] => Object.keys(shape).map((field) => `${store}.${field}`)

const WITHOUT_A_SCHEMA = [
  'secret.executor_token',
  'browser.theme', 'browser.language', 'browser.local_clock', 'browser.quote_interval', 'browser.note_autosave', 'browser.condition_sound',
  'list.setups', 'list.ai_sources', 'list.tags', 'list.session_notes', 'list.backups', 'list.sim_packs',
]

/**
 * **Kept outside Settings, by his ruling** (DESK-NOTIFY-1, 2026-11-23 15:23; D-1097): the signals' desktop notice is the
 * signals box's speaker alone — no Settings row for it (the plan's scope-warden cut 1). The one named exception.
 */
const KEPT_OUTSIDE_SETTINGS = ['voices.signal_notice']

const EXISTING = [
  ...keysOf('guard', GuardSettingsSchema.shape),
  ...keysOf('account', UpdateAccountInputSchema.shape),
  ...keysOf('telegram', TelegramSettingsInputSchema.shape),
  ...keysOf('telegram-prefs', TelegramPrefsInputSchema.shape),
  ...keysOf('ai-key', AiKeyInputSchema.shape),
  ...keysOf('sim', SimSettingsSchema.shape),
  ...keysOf('tips', TipSettingsSchema.shape),
  ...keysOf('plan-chart', PlanChartSettingsSchema.shape),
  ...keysOf('voices', VoiceSettingsSchema.shape).filter((setting) => !KEPT_OUTSIDE_SETTINGS.includes(setting)),
  // SCAN-1 (0093, D-1195): his switch. The consent's three fields are the record of an ON press (rule 7), not settings of their own.
  ...keysOf('scan', ScanAccountSchema.pick({ writes: true }).shape),
  // SCAN-2 (0098, D-1263): the two doors' switches; the consents' fields are the record of an ON press, as above.
  ...keysOf('plan-doors', PlanDoorSwitchesSchema.shape),
  // RISK-FRAME-1 (0094, D-1207): his frame per symbol, on each instrument row of the account.
  ...keysOf('instrument', RiskFrameSchema.shape),
  ...WITHOUT_A_SCHEMA,
]

const placed = BLOCK_IDS.flatMap((id) => BLOCKS[id].settings.map((setting) => ({ setting, id })))

describe('the settings registry (UX-6B, D-819)', () => {
  it('every existing setting is in a block — no orphan', () => {
    const named = new Set(placed.map((one) => one.setting))
    expect(EXISTING.filter((setting) => !named.has(setting))).toEqual([])
  })

  it('keeps exactly the signals’ notice outside every block — the box’s switch, by his ruling', () => {
    expect(KEPT_OUTSIDE_SETTINGS.filter((setting) => !keysOf('voices', VoiceSettingsSchema.shape).includes(setting))).toEqual([])
    expect(placed.filter((one) => KEPT_OUTSIDE_SETTINGS.includes(one.setting))).toEqual([])
    expect(BLOCKS.voices).toMatchObject({ category: 'account', save: 'instant', settings: ['voices.fill_sound', 'voices.order_end_sound'] })
  })

  it('no setting is in two blocks', () => {
    const seen = new Map<string, string[]>()
    for (const { setting, id } of placed) seen.set(setting, [...(seen.get(setting) ?? []), id])
    expect([...seen].filter(([, ids]) => ids.length > 1)).toEqual([])
  })

  it('a block names nothing that does not exist', () => {
    const existing = new Set(EXISTING)
    expect(placed.filter((one) => !existing.has(one.setting))).toEqual([])
  })

  it('every category has a block, and every block one category', () => {
    for (const category of CATEGORY_IDS) expect(blocksOf(category).length, category).toBeGreaterThan(0)
    expect(CATEGORY_IDS.flatMap((category) => blocksOf(category)).toSorted()).toEqual([...BLOCK_IDS].toSorted())
  })

  it('a token or a key is only ever in a block of «اتصال‌ها» that saves on its own (C2)', () => {
    // A token is a field named `token` or `…_token` — `ai_daily_budget_tokens` is a count, not a secret.
    const secret = placed.filter((one) => /[._]token$|^ai-key\.key$/.test(one.setting))
    expect(secret.map((one) => one.setting).toSorted()).toEqual(['ai-key.key', 'secret.executor_token', 'telegram.token'])
    for (const { id } of secret) expect([BLOCKS[id].category, BLOCKS[id].save], id).toEqual(['connections', 'secret'])
  })

  it('every block can be found by its title in both languages', () => {
    for (const id of BLOCK_IDS) for (const language of ['fa', 'en'] as const) expect(BLOCKS[id].labels(language)[0], `${id} ${language}`).toMatch(/\S/)
  })
})
