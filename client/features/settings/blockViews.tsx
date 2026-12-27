import type { ComponentType } from 'react'

import { AccountFactsBlock } from '../accounts/settings/AccountFactsBlock.tsx'
import { AiKeyBlock } from '../ai-chat/settings/AiKeyBlock.tsx'
import { AiRulesBlock } from '../ai-chat/settings/AiRulesBlock.tsx'
import { BackupPanel } from '../backup/BackupPanel.tsx'
import { DayRulesBlock } from '../day-rules/settings/DayRulesBlock.tsx'
import { GuardRulesBlock } from '../live-guard/settings/GuardRulesBlock.tsx'
import { LocalClockSection } from '../local-clock/LocalClockSection.tsx'
import { ModulesBlock } from '../modules/index.ts'
import { ExecRulesBlock } from '../plan-executor/settings/ExecRulesBlock.tsx'
import { PlanBuildRulesBlock } from '../plan-build/settings/PlanBuildRulesBlock.tsx'
import { ConditionSoundSection } from '../plan-conditions/ConditionSoundSection.tsx'
import { ExecutorTokenBlock } from '../plan-executor/settings/ExecutorTokenBlock.tsx'
import { PropRulesBlock } from '../prop-rules/settings/PropRulesBlock.tsx'
import { SessionNotesSection } from '../sessions/settings/SessionNotesSection.tsx'
import { PacksEditor } from '../sim-switch/PacksEditor.tsx'
import { SimSettings } from '../sim-switch/SimSettings.tsx'
import { PlanDoorsBlock, ScanBlock } from '../scan/index.ts'
import { RulesBanner } from '../survive/RulesBanner.tsx'
import { TagsSection } from '../tags/settings/TagsSection.tsx'
import { AiSourcesSection } from './ai-sources/AiSourcesSection.tsx'
import type { CategoryId } from './categories.ts'
import type { BlockProps } from './CategoryForm.tsx'
import { LiveQuoteSection } from './live-quote/LiveQuoteSection.tsx'
import { NoteAutosaveSection } from './note-autosave/NoteAutosaveSection.tsx'
import { LanguageBlock, ThemeBlock } from './preferences/PreferenceBlocks.tsx'
import type { BlockId } from './registry.ts'
import { SetupsSection } from './setups/SetupsSection.tsx'
import { TelegramSection } from './telegram/TelegramSection.tsx'
import { TelegramRulesSection } from './telegram-rules/TelegramRulesSection.tsx'
import { VoicesBlock } from './voices/VoicesBlock.tsx'
import { SymbolRiskBlock } from './symbol-risk/SymbolRiskBlock.tsx'
import { TipSettingsBlock } from '../tips/TipSettingsBlock.tsx'
import { NewPlanChartBlock } from '../plan-chart/index.ts'
import { IdentityBlock } from '../routine/settings/IdentityBlock.tsx'

/**
 * **What draws each block** (UX-6B, D-819) — a total record over `registry.ts`'s ids, so a block with nothing to draw it
 * is a type error, not an empty space. `perAccount`: it is one account's, so its category shows the account picker.
 */
export const BLOCK_VIEWS: Readonly<Record<BlockId, { readonly View: ComponentType<BlockProps>; readonly perAccount: boolean }>> = {
  'account-facts': { View: AccountFactsBlock, perAccount: true },
  'guard-rules': { View: GuardRulesBlock, perAccount: true },
  'day-rules': { View: DayRulesBlock, perAccount: true },
  'prop-rules': { View: PropRulesBlock, perAccount: true },
  'symbol-risk': { View: SymbolRiskBlock, perAccount: true },
  'exec-rules': { View: ExecRulesBlock, perAccount: true },
  'plan-build-rules': { View: PlanBuildRulesBlock, perAccount: true },
  identity: { View: IdentityBlock, perAccount: true },
  voices: { View: VoicesBlock, perAccount: true },
  // The `scan` module's switch, through its door — the client's one counted core→module edge (Q2 = A, D-1195).
  scan: { View: ScanBlock, perAccount: true },
  'plan-doors': { View: PlanDoorsBlock, perAccount: true }, // through the same door: no second edge
  telegram: { View: TelegramSection, perAccount: false },
  'ai-key': { View: AiKeyBlock, perAccount: false },
  'executor-token': { View: ExecutorTokenBlock, perAccount: true },
  'ai-rules': { View: AiRulesBlock, perAccount: true },
  'telegram-rules': { View: TelegramRulesSection, perAccount: false },
  'condition-sound': { View: ConditionSoundSection, perAccount: false },
  setups: { View: SetupsSection, perAccount: false },
  'ai-sources': { View: AiSourcesSection, perAccount: false },
  tags: { View: TagsSection, perAccount: true },
  'session-notes': { View: SessionNotesSection, perAccount: false },
  'live-quote': { View: LiveQuoteSection, perAccount: false },
  'note-autosave': { View: NoteAutosaveSection, perAccount: false },
  'local-clock': { View: LocalClockSection, perAccount: false },
  tips: { View: TipSettingsBlock, perAccount: false },
  'plan-chart': { View: NewPlanChartBlock, perAccount: false },
  theme: { View: ThemeBlock, perAccount: false },
  language: { View: LanguageBlock, perAccount: false },
  backups: { View: BackupsBlock, perAccount: false },
  // Per account only for the executor EA's version, read for the page's account's login (his plan-mode Q2, D-1058).
  modules: { View: ModulesBlock, perAccount: true },
  'sim-settings': { View: SimSettings, perAccount: false },
  'sim-packs': { View: PacksEditor, perAccount: false },
}

/** The backups, on their category arriving unfolded — as their own page did (D-437). */
function BackupsBlock({ onRestored }: BlockProps) {
  return <BackupPanel onRestored={onRestored} open />
}

/**
 * **What a category shows above its blocks that is not a setting**: «سازگاری قوانین» (SURVIVE-1 §4) — his rules read
 * against his prop's — over everything in «حساب» that fixes them.
 */
export function CategoryExtras({ category, account }: { category: CategoryId } & Pick<BlockProps, 'account'>) {
  if (category !== 'account' || account === null) return null
  return <RulesBanner key={account.id} accountId={account.id} />
}
