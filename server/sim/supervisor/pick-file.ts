import { spawn } from 'node:child_process'
import path from 'node:path'

/**
 * **The bar file, picked with Windows' own file dialog** (SIM-3 item 2, D-753). A page can never learn a file's path —
 * the browser hands it bytes, not a name — and the replay needs the path. So the server asks Windows, as the toast
 * does (`server/live/toast.ts`, D-397): Windows PowerShell's own `OpenFileDialog`, no dependency.
 *
 * - **Nothing from the page is in the command.** The starting folder travels in an environment variable; the answer
 *   is the one line the script writes, in UTF-8, so a Farsi folder name arrives whole.
 * - **On top of his window** (an owner form that is `TopMost`), since the server has no window of its own.
 * - **Only his journal opens a dialog.** A run with `HAMRAH_DATA_ROOT` set — every test, every e2e shard — gets a picker
 *   that answers "nothing picked" at once, by `folderOpenerFor`'s line (D-544). The page keeps a path field for that.
 * - Its own time limit is `spawn`'s, not a timer here (D-386).
 */
export type FilePicker = (startIn: string | null) => Promise<string | null>

const SCRIPT = [
  `$ErrorActionPreference = 'Stop'`,
  `[Console]::OutputEncoding = [Text.Encoding]::UTF8`,
  `Add-Type -AssemblyName System.Windows.Forms`,
  `$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }`,
  `$dialog = New-Object System.Windows.Forms.OpenFileDialog`,
  `$dialog.Filter = 'CSV (*.csv)|*.csv|All files (*.*)|*.*'`,
  `if ($env:HAMRAH_PICK_FROM -and (Test-Path -LiteralPath $env:HAMRAH_PICK_FROM)) { $dialog.InitialDirectory = $env:HAMRAH_PICK_FROM }`,
  `if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.FileName) }`,
].join('; ')

export const PICK_TIME_LIMIT_MS = 10 * 60_000

export function filePickerFor(env: NodeJS.ProcessEnv): FilePicker {
  if ((env.HAMRAH_DATA_ROOT?.trim() ?? '') !== '' || process.platform !== 'win32') return () => Promise.resolve(null)
  return (startIn) => new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: PICK_TIME_LIMIT_MS,
      env: { ...env, HAMRAH_PICK_FROM: startIn === null ? '' : path.dirname(startIn) },
    })
    let out = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => { out += chunk })
    child.once('error', (cause) => { console.error(`[pick-file] the file dialog did not start: ${cause.message}`); resolve(null) })
    child.once('close', () => { resolve(out.trim() === '' ? null : out.trim()) })
  })
}
