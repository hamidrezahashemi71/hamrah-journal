import { localDay } from '../../shared/time.ts'
import { listAccounts } from '../features/accounts/api.ts'
import { IconButton } from '../design/index.ts'
import { landingRoute, readLastAccount } from './landing.ts'
import { APP_WORDS } from './locale/index.ts'
import { useWords } from './locale/useWords.ts'
import { goBack, navigate } from './useRoute.ts'

/**
 * **«بازگشت» — at the start of every bar but the journal's** (UX-10A item 5, D-1015): the page he came from, if this tab
 * moved inside the app (`back.ts`); otherwise the journal — the account he used last, today, as an empty address lands.
 * A step back is an ordinary change of address, so Settings' «ذخیره نشده — بروم؟» still asks first (D-819).
 *
 * Filled into the toolbar's slot from `App.tsx`, as the preferences are: `design/` may not import from `app/`. `toJournal` is
 * also «جست‌وجو»'s Esc with no step to take back (SEARCH-1, D-1177) — one way to the journal.
 */
export function toJournal(): void {
  listAccounts(new AbortController().signal)
    .then((accounts) => { navigate(landingRoute(accounts, readLastAccount(() => window.localStorage), localDay())) })
    .catch(() => { navigate({ name: 'accounts' }) }) // the accounts screen shows the real error, as the landing does
}

/** The archived accounts are reached from «حساب‌ها» (UX-11 item 25, D-1069): with no step to take back, their back goes there. */
function toAccounts(): void {
  navigate({ name: 'accounts' })
}

function BackButton({ elsewhere }: { elsewhere: () => void }) {
  const words = useWords(APP_WORDS)
  return <IconButton icon="back" label={words.back} data-back onClick={() => { goBack(elsewhere) }} />
}

/** Hoisted, as `PREFERENCES` is: one element, not a new one on every render. */
export const BACK = <BackButton elsewhere={toJournal} />
export const BACK_TO_ACCOUNTS = <BackButton elsewhere={toAccounts} />
