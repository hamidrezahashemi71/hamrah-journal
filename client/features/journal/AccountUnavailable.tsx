import { navigate } from '../../app/useRoute.ts'
import { Button, Toolbar } from '../../design/index.ts'
import styles from './MonthPage.module.css'

/**
 * The account itself could not be read.
 *
 * Titled "Could not open this account", not "Not found": a transient 500 or a dropped connection
 * says nothing about whether the account exists, and the old wording asserted it did not — then
 * offered no way to find out, because there was no retry. Both ways out are here now, with the
 * one that keeps him where he is first.
 *
 * Moved out of `MonthPage` unchanged on 11c″ (the ~250-line rule); it is still that page's state, so
 * it still wears that page's styles.
 */
export function AccountUnavailable({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className={styles.page}>
      <Toolbar title="Could not open this account" />
      <div className={styles.body}>
        <p className={styles.error} role="alert">
          {message}
        </p>
        <div className={styles.errorActions}>
          <Button variant="primary" onClick={onRetry}>
            Try again
          </Button>
          <Button variant="secondary" onClick={() => { navigate({ name: 'accounts' }) }}>
            Back to accounts
          </Button>
        </div>
      </div>
    </div>
  )
}
