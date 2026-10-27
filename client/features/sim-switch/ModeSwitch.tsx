import { useWords } from '../../app/locale/useWords.ts'
import { ChipGroup } from '../../design/index.ts'
import { SIM_SWITCH_WORDS } from './locale/index.ts'
import { useSimEngine, type WindowMode } from './useSimEngine.ts'

/**
 * **«کار | شبیه‌ساز» — which journal the window shows** (SIM-3 item 1, D-750). Two chips, one always pressed: pressing
 * the pressed one again changes nothing (a window always shows one of the two). Rendered where his journal's window
 * provides the control — every toolbar, and the simulator's band — and nowhere on the simulator's own page.
 */
export function ModeSwitch() {
  const words = useWords(SIM_SWITCH_WORDS)
  const engine = useSimEngine()
  if (engine === null) return null
  return (
    <ChipGroup<WindowMode>
      name="window-mode" label={words.switchLabel} value={engine.mode}
      chips={[{ value: 'work', label: words.work }, { value: 'sim', label: words.sim }]}
      onChange={(next) => { if (next !== null && next !== engine.mode) engine.enter(next) }}
    />
  )
}
