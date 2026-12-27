import type { Language } from '../../app/language.ts'
import { wordsFor, type LocalePair } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { ACCOUNTS_WORDS } from '../accounts/locale/index.ts'
import { AI_CHAT_WORDS } from '../ai-chat/locale/index.ts'
import { BACKUP_WORDS } from '../backup/locale/index.ts'
import { DAY_RULES_WORDS } from '../day-rules/locale/index.ts'
import { LIVE_GUARD_WORDS } from '../live-guard/locale/index.ts'
import { LIVE_TRADE_WORDS } from '../live-trade/locale/index.ts'
import { LOCAL_CLOCK_WORDS } from '../local-clock/locale/index.ts'
import { MODULES_WORDS } from '../modules/index.ts'
import { NOTE_EDITOR_WORDS } from '../note-editor/locale/index.ts'
import { PLAN_BUILD_WORDS } from '../plan-build/locale/index.ts'
import { PLAN_CONDITIONS_WORDS } from '../plan-conditions/locale/index.ts'
import { PLAN_EXECUTOR_WORDS } from '../plan-executor/locale/index.ts'
import { ROUTINE_WORDS } from '../routine/locale/index.ts'
import { SESSIONS_WORDS } from '../sessions/locale/index.ts'
import { SIM_SWITCH_WORDS } from '../sim-switch/locale/index.ts'
import { SURVIVE_WORDS } from '../survive/locale/index.ts'
import { TAG_WORDS } from '../tags/locale/index.ts'
import { TIPS_WORDS } from '../tips/locale/index.ts'
import { PLAN_CHART_WORDS } from '../plan-chart/index.ts'
import type { CategoryId } from './categories.ts'
import { SETTINGS_WORDS } from './locale/index.ts'
import { SYMBOL_RISK_WORDS } from './symbol-risk/locale/index.ts'
import { TELEGRAM_WORDS } from './telegram/locale/index.ts'
import { TELEGRAM_RULES_WORDS } from './telegram-rules/locale/index.ts'
import { VOICES_WORDS } from './voices/locale/index.ts'

/**
 * **Every setting, in exactly one category** (UX-6B, D-819) — the registry the page draws from and searches, and that
 * `registry.test.ts` holds against the schemas: an orphan field, or one in two blocks, is red.
 *
 * A **block** is one part of a category's pane — what one existing route (or this browser's storage) writes. `settings`
 * names what it holds, as `<store>.<field>`; `save` says how it is written:
 * - `category`: through the category's one «ذخیره» (it registers with `CategoryForm`);
 * - `secret`: its own show-once save — a token or a key never rides in another write (C2);
 * - `rows`: a list whose rows are pressed one by one, each saved at once (setups, tags, packs, backups);
 * - `instant`: applied as pressed, outside the save — theme and language, which the toolbar also offers (D-821);
 * - `none`: a list to read, holding no setting — «افزونه‌ها» (MOD-1, D-1058); no «ذخیره», nothing to guard.
 * `labels` are the words the block shows, for the search box — the same locale entries it renders.
 */
export const BLOCK_IDS = [
  'account-facts', 'guard-rules', 'day-rules', 'prop-rules', 'symbol-risk', 'exec-rules', 'plan-build-rules', 'identity', 'voices', 'scan', 'plan-doors',
  'telegram', 'ai-key', 'executor-token',
  'ai-rules',
  'telegram-rules', 'condition-sound',
  'setups', 'ai-sources', 'tags', 'session-notes', 'live-quote', 'note-autosave', 'local-clock', 'tips', 'plan-chart', 'theme', 'language',
  'backups',
  'modules',
  'sim-settings', 'sim-packs',
] as const

export type BlockId = (typeof BLOCK_IDS)[number]
export type BlockSave = 'category' | 'secret' | 'rows' | 'instant' | 'none'

export interface BlockEntry {
  readonly category: CategoryId
  readonly save: BlockSave
  /** What it holds, `<store>.<field>`. */
  readonly settings: readonly string[]
  /** Its title first, then its fields' labels — in the language on screen. */
  readonly labels: (language: Language) => readonly string[]
  /** Drawn only in his journal's window (the simulator's own journal has no engine to set). */
  readonly where?: 'journal-window'
}

/** A block's words, read from the locale pair it renders with. */
const from = <W>(pair: LocalePair<W>, pick: (words: Words<W>) => readonly string[]) => (language: Language): readonly string[] => pick(wordsFor(pair, language))

const prefixed = (store: string, fields: readonly string[]): readonly string[] => fields.map((field) => `${store}.${field}`)

export const BLOCKS: Readonly<Record<BlockId, BlockEntry>> = {
  'account-facts': {
    category: 'account', save: 'category',
    settings: prefixed('account', ['name', 'account_type', 'broker', 'currency', 'opened_on', 'initial_balance_minor', 'risk_pct_max_bp', 'rr_min_hundredths', 'daily_loss_max_bp', 'mt5_account_number']),
    labels: from(ACCOUNTS_WORDS, (w) => [w.form.name, w.form.type, w.form.broker, w.form.currency, w.form.openedOn, w.form.startingBalance, w.form.maxRisk, w.form.minRr, w.form.dailyLoss]),
  },
  'guard-rules': {
    category: 'account', save: 'category',
    settings: prefixed('guard', ['no_stop_seconds', 'revenge_minutes', 'allowed_from_minute', 'allowed_to_minute', 'drawdown_max_bp', 'budget_bp', 'lock_trigger_bp', 'lock_level_bp', 'rollover_minute', 'max_adds', 'auto_record', 'ctx_with_bp', 'ctx_range_bp', 'ctx_against_bp', 'news_weight_bp']),
    labels: from(LIVE_GUARD_WORDS, ({ settings: w }) => [w.title, w.noStop, w.revenge, w.drawdown, w.hoursFrom, w.hoursTo, w.budget, w.lockTrigger, w.lockLevel, w.rollover, w.maxAdds, w.autoRecord, w.ctxWith, w.ctxRange, w.ctxAgainst, w.newsWeight]),
  },
  'day-rules': {
    category: 'account', save: 'category',
    settings: prefixed('guard', ['max_trades_per_day', 'end_moods', 'balance_intraday', 'first_touch_warning', 'missed_urge_minutes', 'plan_min_bp', 'day_stop_losses', 'day_stop_group_seconds', 'week_kill_r_hundredths']),
    labels: from(DAY_RULES_WORDS, ({ settings: w }) => [w.dayRules, w.maxTrades, w.endMoods, w.balance, w.firstTouch, w.missedUrge, ...Object.values(w.ceiling).map((row) => row.label)]),
  },
  'prop-rules': {
    category: 'account', save: 'category',
    settings: prefixed('guard', [
      'prop_open_risk_max_bp', 'prop_floating_loss_max_bp', 'prop_basis', 'prop_daily_dd_max_bp', 'prop_daily_dd_basis', 'prop_total_dd_max_bp',
      'prop_total_dd_mode', 'prop_phase', 'prop_target_bp', 'prop_min_trading_days', 'strategy_max_dd_r_hundredths', 'survival_safety_hundredths',
      'prop_chance_again', 'allowed_setups',
    ]),
    labels: (language) => {
      const guard = wordsFor(LIVE_GUARD_WORDS, language)
      const survive = wordsFor(SURVIVE_WORDS, language).settings
      const [prop, ceiling] = [guard.prop.settings, guard.ceiling.settings]
      return [prop.title, prop.openRisk, prop.floating, prop.basis, ceiling.dailyDd, ceiling.dailyBasis, ceiling.totalDd, ceiling.totalMode, ceiling.phase, ceiling.target, ceiling.minDays,
        survive.worstDd, survive.safety, survive.chanceAgain, survive.setups]
    },
  },
  // His risk frame per symbol (RISK-FRAME-1, 0094, D-1207): a row per instrument of the account, both numbers on the row.
  'symbol-risk': {
    category: 'account', save: 'category',
    settings: prefixed('instrument', ['risk_per_trade_bp', 'day_loss_max_bp']),
    labels: from(SYMBOL_RISK_WORDS, (w) => [w.title, w.perTrade, w.dayCap]),
  },
  'exec-rules': {
    category: 'account', save: 'category',
    settings: prefixed('guard', ['executor_enabled', 'plan_lapse_minutes']),
    labels: from(PLAN_EXECUTOR_WORDS, ({ settings: w }) => [w.title, w.switch, w.lapse]),
  },
  telegram: {
    category: 'connections', save: 'secret',
    settings: prefixed('telegram', ['token', 'chat_id', 'proxy_url', 'levels', 'language']),
    labels: from(TELEGRAM_WORDS, (w) => [w.title, w.token, w.chatId, w.proxy, w.levels, w.language]),
  },
  'ai-key': {
    category: 'connections', save: 'secret',
    settings: prefixed('ai-key', ['key', 'expires_on']),
    labels: from(AI_CHAT_WORDS, ({ settings: w }) => [w.keyTitle, w.key, w.expiresOn]),
  },
  'executor-token': {
    category: 'connections', save: 'secret',
    settings: ['secret.executor_token'],
    labels: from(PLAN_EXECUTOR_WORDS, ({ settings: w }) => [w.tokenTitle, w.token]),
  },
  'plan-build-rules': {
    category: 'account', save: 'category',
    settings: prefixed('guard', ['stop_atr_sp2l_hundredths', 'stop_atr_blsh_hundredths', 'stop_atr_trend_hundredths', 'entry_far_atr_hundredths']),
    labels: from(PLAN_BUILD_WORDS, ({ settings: w }) => [w.title, w.stop.SP2L, w.stop.BLSH, w.stop.TREND, w.entryFar]),
  },
  // SMB7-C (0062): his identity sentence and the 30-day one-setup challenge — per account, beside its setup list.
  identity: {
    category: 'account', save: 'category',
    settings: prefixed('guard', ['identity_text', 'setup_challenge_from']),
    labels: from(ROUTINE_WORDS, ({ settings: w }) => [w.title, w.identity, w.challenge]),
  },
  // DESK-NOTIFY-1 (0084, D-1097): the fill's sound, the account's own and on the server — applied as pressed, like the theme.
  // The signals' notice (`voices.signal_notice`) is the signals box's switch alone, by his ruling — in no block here.
  voices: { category: 'account', save: 'instant', settings: ['voices.fill_sound', 'voices.order_end_sound'], labels: from(VOICES_WORDS, (w) => [w.title, w.fill.label, w.orderEnd.label]) },
  // SCAN-1 (0093, D-1195): the `scan` module's switch, per account, the press its consent — applied as pressed; only in his journal's
  // window (the simulator's listener never writes). Found by the area's name, the block's own title — core's words, so this file
  // reaches no module (the import ratchet's cap: the module's one client edge is blockViews.tsx's).
  scan: {
    category: 'account', save: 'instant', where: 'journal-window', settings: ['scan.writes'],
    labels: from(MODULES_WORDS, (w) => [w.areas.scan.name]),
  },
  // SCAN-2 (0098, D-1263): «پلن از چت»'s two switches — `scan`'s rules, each press its own consent.
  'plan-doors': {
    category: 'account', save: 'instant', where: 'journal-window', settings: ['plan-doors.pastes', 'plan-doors.files'],
    labels: from(MODULES_WORDS, (w) => [w.planDoors]),
  },
  'ai-rules': {
    category: 'chat', save: 'category',
    settings: prefixed('guard', ['ai_model', 'ai_daily_budget_tokens', 'ai_time_gates']),
    labels: from(AI_CHAT_WORDS, ({ settings: w }) => [w.title, w.model, w.budget, w.gates]),
  },
  'condition-sound': { category: 'alerts', save: 'category', settings: ['browser.condition_sound'], labels: from(PLAN_CONDITIONS_WORDS, ({ sound: w }) => [w.title]) }, // its row's name (a voice's row since D-1137)
  'telegram-rules': {
    category: 'alerts', save: 'category',
    settings: prefixed('telegram-prefs', ['muted_rules', 'repeat_minutes']),
    labels: from(TELEGRAM_RULES_WORDS, (w) => [w.title, w.send, w.repeat]),
  },
  setups: { category: 'journal', save: 'rows', settings: ['list.setups'], labels: from(SETTINGS_WORDS, (w) => [w.setups.title]) },
  'ai-sources': { category: 'journal', save: 'rows', settings: ['list.ai_sources'], labels: from(SETTINGS_WORDS, (w) => [w.sources.title]) },
  tags: { category: 'journal', save: 'rows', settings: ['list.tags'], labels: from(TAG_WORDS, (w) => [w.title]) },
  'session-notes': {
    category: 'journal', save: 'category', settings: ['list.session_notes'],
    labels: from(SESSIONS_WORDS, (w) => [w.settings.title, ...Object.values(w.names)]),
  },
  'live-quote': { category: 'journal', save: 'category', settings: ['browser.quote_interval'], labels: from(LIVE_TRADE_WORDS, ({ settings: w }) => [w.title, w.every]) },
  'note-autosave': { category: 'journal', save: 'category', settings: ['browser.note_autosave'], labels: from(NOTE_EDITOR_WORDS, ({ settings: w }) => [w.title, w.every]) },
  'local-clock': { category: 'journal', save: 'category', settings: ['browser.local_clock'], labels: from(LOCAL_CLOCK_WORDS, (w) => [w.label]) },
  // MENTOR-1B: the mentor's tips — this machine's `tips.json`, through the category's «ذخیره».
  tips: {
    category: 'journal', save: 'category', settings: prefixed('tips', ['max_per_day', 'repeat_gap_days', 'window_seconds', 'desktop']),
    labels: from(TIPS_WORDS, ({ settings: w }) => [w.title, w.maxPerDay, w.repeatGap, w.windowSeconds, w.desktop]),
  },
  // UX-11 item 28 (D-1051): a new plan on the chart from its first save — this machine's `plan-chart.json`, through «ذخیره».
  'plan-chart': {
    category: 'journal', save: 'category', settings: prefixed('plan-chart', ['new_plan_on_chart']),
    labels: from(PLAN_CHART_WORDS, ({ settings: w }) => [w.title, w.switch]),
  },
  theme: { category: 'journal', save: 'instant', settings: ['browser.theme'], labels: from(COMMON_WORDS, (w) => [w.preferences.theme]) },
  language: { category: 'journal', save: 'instant', settings: ['browser.language'], labels: from(COMMON_WORDS, (w) => [w.preferences.language]) },
  backups: { category: 'backup', save: 'rows', settings: ['list.backups'], labels: from(BACKUP_WORDS, (w) => [w.title]) },
  // MOD-1 (D-1058): every area, what it contacts, what it needs and the version seen — read only, so it holds no setting.
  // Found by its title alone: its rows are the areas' names, and «Telegram» typed should not light it beside Telegram's own.
  modules: { category: 'modules', save: 'none', settings: [], labels: from(MODULES_WORDS, (w) => [w.title]) },
  'sim-settings': {
    category: 'sim', save: 'category', where: 'journal-window',
    settings: prefixed('sim', ['bars', 'broker_offset_minutes']),
    labels: from(SIM_SWITCH_WORDS, ({ form: w }) => [w.title, w.bars, w.offset]),
  },
  'sim-packs': { category: 'sim', save: 'rows', where: 'journal-window', settings: ['list.sim_packs'], labels: from(SIM_SWITCH_WORDS, ({ form: w }) => [w.packs]) },
}

/** A category's blocks, in the order the pane draws and the save writes them. */
export function blocksOf(category: CategoryId): readonly BlockId[] {
  return BLOCK_IDS.filter((id) => BLOCKS[id].category === category)
}
