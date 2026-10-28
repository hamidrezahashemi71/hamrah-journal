import type { ReactNode } from 'react'

import { bpText, tenthsText } from '../../../shared/live-guard/prop.ts'
import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import { openFindings, type Finding } from '../../../shared/survive/consistency.ts'
import { survivalRiskBp } from '../../../shared/survive/survival-risk.ts'
import { tomorrowAnswer, type Tomorrow } from '../../../shared/survive/tomorrow.ts'
import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import type { Words } from '../../app/locale/words.ts'
import type en from './locale/en.ts'

/**
 * **SURVIVE-1's sentences** — pure: the shared answers in, the locale's words out. Nothing here judges: «فردا» is
 * `tomorrowAnswer`'s, the findings `ruleFindings`', R32 `survivalRiskBp`'s; this only says them.
 */
export type SurviveWords = Words<typeof en>

/** «فردا معامله می‌کنم؟ بله | در خطر: … به 72.0 % می‌رسد | نه: … نقض می‌شود | نامشخص — …», with the last chance after it. */
export function tomorrowLine(answer: Tomorrow, lastChance: boolean, words: SurviveWords): ReactNode[] {
  const said = words.tomorrow
  const verdict =
    answer.state === 'yes' ? said.yes
    : answer.state === 'at_risk' ? said.atRisk(said.limit[answer.limit], tenthsText(answer.pct_tenths))
    : answer.state === 'no' ? said.no(said.limit[answer.limit])
    : said.unknown[answer.why]
  return [said.question, ' ', verdict, ...(lastChance ? [' · ', said.lastChance] : [])]
}

/** «قوانین: N ناسازگاری» — only while one is open; (f) is information and opens nothing. */
export function rulesStripLine(findings: readonly Finding[] | undefined, words: SurviveWords): string | null {
  const open = openFindings(findings ?? [])
  return open.length === 0 ? null : words.rules.strip(String(open.length))
}

/** A finding's title, and its two figures side by side — or, for (a), which prop fields are still empty. */
export function findingDetail(finding: Finding, words: SurviveWords): { readonly title: string; readonly detail: ReactNode | null } {
  const said = words.rules
  const title = said.finding[finding.key]
  if (finding.missing !== undefined) return { title, detail: said.missing(finding.missing.map((field) => said.field[field]).join('، ')) }
  if (finding.ours_bp === null || finding.theirs_bp === null) return { title, detail: null }
  return { title, detail: said.pair(bpText(finding.ours_bp), bpText(finding.theirs_bp)) }
}

/** R32's survival risk of these settings, null while it is off. */
export const survivalOf = (settings: Pick<GuardSettings, 'prop_total_dd_max_bp' | 'strategy_max_dd_r_hundredths' | 'survival_safety_hundredths'>): number | null =>
  survivalRiskBp(settings.prop_total_dd_max_bp, settings.strategy_max_dd_r_hundredths, settings.survival_safety_hundredths)

/** «ریسک بقا 0.73 % (بدترین افت 11R × 1.5 در 12 %)» — the gate row's words; null while R32 is off. */
export function survivalLabel(settings: Pick<GuardSettings, 'prop_total_dd_max_bp' | 'strategy_max_dd_r_hundredths' | 'survival_safety_hundredths'>, words: SurviveWords): ReactNode | null {
  const bp = survivalOf(settings)
  const { prop_total_dd_max_bp: total, strategy_max_dd_r_hundredths: dd } = settings
  if (bp === null || total === null || dd === null) return null
  return words.survival.label(bpText(bp), bpText(dd), bpText(settings.survival_safety_hundredths), bpText(total))
}

/**
 * **The strip's two SURVIVE-1 notices** — today, while the guard watches this account: «فردا …» first in the notices
 * row (the guard's first question, D-783); and «قوانین: N ناسازگاری», muted, while a finding is open — today whatever
 * the guard is doing, since the findings are Settings, not MetaTrader. Neither is a row of its own: every day keeps the
 * strip's one height (D-638).
 */
export function surviveNotices(
  guard: GuardStatus | null, accountId: string, findings: readonly Finding[] | undefined, words: SurviveWords,
): { readonly survive: { readonly line: ReactNode[]; readonly state: string; readonly hint: string } | null; readonly rules: string | null } {
  if (guard === null) return { survive: null, rules: null }
  const rules = rulesStripLine(findings, words)
  const facts = guard.state === 'watching' && guard.account_id === accountId ? (guard.survive ?? null) : null
  const answer = facts === null ? null : tomorrowAnswer(facts)
  return {
    survive: facts === null || answer === null ? null : { line: tomorrowLine(answer, facts.last_chance, words), state: answer.state, hint: words.tomorrow.hint },
    rules,
  }
}
