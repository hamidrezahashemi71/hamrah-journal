import { useEffect } from 'react'

import { ruleFindings, type Finding, type FindingField } from '../../../shared/survive/consistency.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { listAccounts } from '../accounts/api.ts'
import { readGuardSettings, RULES_CHANGED } from '../live-guard/api.ts'
import settings from '../settings/Settings.module.css'
import { SURVIVE_WORDS } from './locale/index.ts'
import { findingDetail } from './surviveText.ts'
import styles from './RulesBanner.module.css'

/** The prop form's boxes each finding is fixed in; every other field is the account editor's. */
const PROP_BOX: Partial<Record<FindingField, string>> = {
  prop_daily_dd_max_bp: 'dailyDd', prop_total_dd_max_bp: 'totalDd', prop_target_bp: 'target', prop_min_trading_days: 'minDays', prop_total_dd_mode: 'totalMode',
}

/**
 * **«سازگاری قوانین» at the top of Settings → «حساب»** (SURVIVE-1 §4, D-782): his own rules against his prop's, each
 * finding a named row with the two figures side by side and a way to the field. Read from what is stored — the account
 * and its settings — and read again the moment any form saves (`RULES_CHANGED`), so a row goes as its field is fixed,
 * with no reload. It warns; nothing here blocks or corrects.
 */
export function RulesBanner({ accountId }: { accountId: string }) {
  const words = useWords(SURVIVE_WORDS).rules
  const read = useResource(async (signal) => {
    const [stored, accounts] = await Promise.all([readGuardSettings(accountId, signal), listAccounts(signal)])
    const account = accounts.find((one) => one.id === accountId)
    return account === undefined ? null : ruleFindings(account, stored)
  }, [accountId])
  const { reload } = read
  useEffect(() => {
    window.addEventListener(RULES_CHANGED, reload)
    return () => { window.removeEventListener(RULES_CHANGED, reload) }
  }, [reload])

  const findings = read.data
  if (findings === null) return null
  return (
    <section className={styles.banner} aria-label={words.title} data-rules-banner={findings.some((one) => one.severity === 'warn') ? 'open' : 'clean'}>
      <h3 className={settings.legend}>{words.title}</h3>
      {findings.length === 0 ? <p className={settings.intro}>{words.clean}</p> : (
        <ul className={styles.rows}>{findings.map((finding) => <Row key={finding.key} finding={finding} />)}</ul>
      )}
    </section>
  )
}

function Row({ finding }: { finding: Finding }) {
  const words = useWords(SURVIVE_WORDS)
  const { title, detail } = findingDetail(finding, words)
  const box = PROP_BOX[finding.field]
  const focus = (): void => { document.querySelector<HTMLElement>(`[data-guard-setting="${box ?? ''}"]`)?.focus() }
  return (
    <li className={finding.severity === 'info' ? styles.info : styles.row} data-rule-finding={finding.key}>
      <span className={styles.title}>{finding.severity === 'info' ? `${words.rules.info}: ` : ''}{title}</span>
      {detail !== null && <span className={styles.detail}>{detail}</span>}
      {box === undefined
        ? <span className={styles.where}>{words.rules.inAccountEditor(words.rules.field[finding.field])}</span>
        : <button type="button" className={styles.fix} onClick={focus} data-rule-fix={box}>{words.rules.fix}</button>}
    </li>
  )
}
