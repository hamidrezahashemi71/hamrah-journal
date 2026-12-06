import type { Account } from '../../../shared/schemas/account.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { addressedAccountOf } from '../accounts/index.ts'
import { SETTINGS_WORDS } from './locale/index.ts'
import styles from './SettingsCategories.module.css'

/**
 * **Which account Settings is about**: its picker lists his archived accounts after the open ones (a finished challenge
 * may still be given its firm's rules), so an archived account's address is known here.
 */
export function settingsAccountOf(accounts: readonly Account[] | null, addressed: string | null, last: string | null): Account | 'unknown' | null {
  return addressedAccountOf(accounts, addressed, last, 'listed')
}

/**
 * **An address naming none of his accounts** (D-1171), in a category whose blocks are one account's: one quiet line and
 * the way back to his accounts, in place of the picker — and every block is given no account, so none draws another's.
 */
export function SettingsUnknownAccount() {
  const words = useWords(SETTINGS_WORDS)
  const common = useWords(COMMON_WORDS)
  return (
    <div className={styles.unknown} data-settings-unknown-account>
      <p className={styles.intro}>{words.unknownAccount}</p>
      <Button variant="secondary" onClick={() => { window.location.hash = '#/accounts' }}>{common.backToAccounts}</Button>
    </div>
  )
}
