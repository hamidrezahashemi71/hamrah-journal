/**
 * **What the simulator's engine inherits from his journal: only these** (SIM-3, D-750).
 *
 * His journal's environment names his journal — `HAMRAH_DATA_ROOT`, `PORT`, `HAMRAH_LIVE_GUARD`, `HAMRAH_EXEC_FOLDER`,
 * `CLIENT_URL` and whatever a test set — and the launcher passes its environment on to the SIM journal it starts. So
 * the child is given an allow-list, never his environment minus a deny-list: a variable added to WORK next year cannot
 * reach the simulator by default. `simJournalEnv` then sets every path the SIM journal uses, as under `pnpm sim`.
 *
 * Windows' own (a Node or Python child cannot start without `SystemRoot`, nor find its interpreter without `PATH`),
 * `APPDATA` (which `simRefusals` reads to keep the SIM's folders out of MetaTrader's Common), and the simulator's two.
 */
export const SIM_ENGINE_ENV_KEYS = [
  'SystemRoot', 'SYSTEMROOT', 'windir', 'WINDIR', 'PATH', 'Path', 'PATHEXT', 'ComSpec', 'COMSPEC',
  'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'TEMP', 'TMP',
  'HAMRAH_SIM_ROOT', 'HAMRAH_SIM_PYTHON',
] as const

export function simEngineEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const picked: NodeJS.ProcessEnv = {}
  for (const key of SIM_ENGINE_ENV_KEYS) {
    const value = env[key]
    if (value !== undefined) picked[key] = value
  }
  return picked
}
