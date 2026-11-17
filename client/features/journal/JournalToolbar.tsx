import { useWords } from '../../app/locale/useWords.ts'
import { navigate } from '../../app/useRoute.ts'
import { Button, Toolbar } from '../../design/index.ts'
import { PIP_HOST } from '../plan-pin/pip.ts'
import { PlanPinButton, type PlanPinSource } from '../plan-pin/PlanPinButton.tsx'
import { JOURNAL_WORDS } from './locale/index.ts'

/**
 * **The day view's top bar**: the account's name, «محاسبهٔ حجم» (or `C`), «پنل پلن‌ها» where the browser has Document
 * Picture-in-Picture (PIN-1, D-1005), and «حساب‌ها». Moved out of `MonthPage` when the panel's button would have taken
 * that file past the 250-line ratchet (`file-length.test.ts`) — the block as it was, one button added.
 */
export function JournalToolbar({ onCalculate, pin }: { readonly onCalculate: () => void; readonly pin: PlanPinSource }) {
  const words = useWords(JOURNAL_WORDS)
  return (
    <Toolbar title={<span dir="auto">{pin.accountName ?? '…'}</span>}>
      <Button variant="ghost" size="sm" aria-keyshortcuts="c" onClick={onCalculate}>
        {words.toolbar.positionSize}
      </Button>
      <PlanPinButton host={PIP_HOST} source={pin} />
      <Button variant="ghost" size="sm" onClick={() => { navigate({ name: 'accounts' }) }}>
        {words.toolbar.accounts}
      </Button>
    </Toolbar>
  )
}
