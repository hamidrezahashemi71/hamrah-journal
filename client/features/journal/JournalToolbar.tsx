import { useWords } from '../../app/locale/useWords.ts'
import { navigate } from '../../app/useRoute.ts'
import { Button, Toolbar } from '../../design/index.ts'
import { PIP_HOST } from '../plan-pin/pip.ts'
import { PlanPinButton, type PlanPinSource } from '../plan-pin/PlanPinButton.tsx'
import { JOURNAL_WORDS } from './locale/index.ts'

/**
 * **The day view's top bar**: the account's name, «پنل پلن‌ها» where the browser has Document Picture-in-Picture (PIN-1,
 * D-1005), and «حساب‌ها». «محاسبهٔ حجم» left it with UX-10A item 4 (D-1015, his brief): the calculator is still the
 * sidebar's entry and the `C` key. Moved out of `MonthPage` when the panel's button would have taken that file past the
 * 250-line ratchet (`file-length.test.ts`).
 */
export function JournalToolbar({ pin }: { readonly pin: PlanPinSource }) {
  const words = useWords(JOURNAL_WORDS)
  return (
    <Toolbar title={<span dir="auto">{pin.accountName ?? '…'}</span>}>
      <PlanPinButton host={PIP_HOST} source={pin} />
      <Button variant="ghost" size="sm" onClick={() => { navigate({ name: 'accounts' }) }}>
        {words.toolbar.accounts}
      </Button>
    </Toolbar>
  )
}
