import { spawn } from 'node:child_process'

/**
 * **«ذخیرهٔ CSV»'s folder, picked with Windows' own folder dialog** (STATS-1A, the owner's ruling R4; D-899). A page can
 * never learn a folder's path, and the exporter writes by path — so the server asks Windows, as the SIM's bar-file
 * picker does (`server/sim/supervisor/pick-file.ts`, D-753): Windows PowerShell's own `FolderBrowserDialog`, no dependency.
 *
 * - **Nothing from the page is in the command.** The starting folder travels in an environment variable; the answer
 *   is the one line the script writes, in UTF-8, so a Farsi folder name arrives whole. Cancelled: no line, `null`.
 * - **On top of his window** (an owner form that is `TopMost`), since the server has no window of its own.
 * - **Only his journal opens a dialog.** A run with `HAMRAH_DATA_ROOT` set — every test, every e2e shard — gets a picker
 *   that answers "nothing picked" at once, by `folderOpenerFor`'s line (D-544); tests that need a folder inject one.
 * - Its own time limit is `spawn`'s, not a timer here (D-386).
 */
export type FolderPicker = (startIn: string | null) => Promise<string | null>

const SCRIPT = [
  `$ErrorActionPreference = 'Stop'`,
  `[Console]::OutputEncoding = [Text.Encoding]::UTF8`,
  `Add-Type -AssemblyName System.Windows.Forms`,
  `$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }`,
  `$dialog = New-Object System.Windows.Forms.FolderBrowserDialog`,
  `$dialog.ShowNewFolderButton = $true`,
  `if ($env:HAMRAH_PICK_FROM -and (Test-Path -LiteralPath $env:HAMRAH_PICK_FROM)) { $dialog.SelectedPath = $env:HAMRAH_PICK_FROM }`,
  `if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }`,
].join('; ')

export const PICK_FOLDER_TIME_LIMIT_MS = 10 * 60_000

/** No dialog, ever: what a test run gets, and what a machine other than Windows gets. */
export const NO_FOLDER: FolderPicker = () => Promise.resolve(null)

export function folderPickerFor(env: NodeJS.ProcessEnv): FolderPicker {
  if ((env.HAMRAH_DATA_ROOT?.trim() ?? '') !== '' || process.platform !== 'win32') return NO_FOLDER
  return (startIn) => new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], {
      windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], timeout: PICK_FOLDER_TIME_LIMIT_MS,
      env: { ...env, HAMRAH_PICK_FROM: startIn ?? '' },
    })
    let out = ''
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => { out += chunk })
    child.once('error', (cause) => { console.error(`[pick-folder] the folder dialog did not start: ${cause.message}`); resolve(null) })
    child.once('close', () => { resolve(out.trim() === '' ? null : out.trim()) })
  })
}
