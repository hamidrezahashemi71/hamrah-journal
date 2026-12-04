import { useContext } from 'react'

import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { DayRulesContext, useBalanceVeil } from './dayRules.ts'
import { DAY_RULES_WORDS } from './locale/index.ts'
import styles from './VeilEye.module.css'

/**
 * **The eye of one account's hidden balance** (D-1144) — where a page draws that account's money away from the month
 * header: «آمار»'s trades and the reconcile dialog's two balances. Drawn only while the balance is off for today (his
 * switch, the account's type, or a read that failed — D-1142); a press is a look for this session alone, counted for the
 * day review as the header's (D-667). The header's own eye stays its own: it also holds this browser's choice on a day
 * the balance shows (D-576). Its words are the header eye's, approved — FARSI_COPY_REVIEW §162.
 *
 * Only inside its own account's rules (`AccountRules`): a look is the rules' account's, so an eye of another account
 * would lift the wrong one. And not while that read is on its way: the money is hidden then too, but an eye drawn for a
 * balance the read may yet show would count a look at nothing, under his tab's day rather than the broker's.
 */
export function VeilEye({ accountId }: { accountId: string }) {
  const scope = useContext(DayRulesContext)
  const veil = useBalanceVeil(accountId)
  const words = useWords(DAY_RULES_WORDS).eye
  if (scope.accountId !== accountId || scope.status === 'loading' || !veil.off) return null
  const label = veil.revealed ? words.hide : words.show
  return (
    <button
      type="button"
      className={styles.eye}
      aria-pressed={!veil.revealed}
      aria-label={label}
      title={label}
      data-veil-eye={accountId}
      onClick={veil.revealed ? veil.hide : veil.reveal}
    >
      <Icon name={veil.revealed ? 'showTwin' : 'hideTwin'} size="glyph" />
    </button>
  )
}
