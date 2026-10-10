import { spawn } from 'node:child_process'

/**
 * **A Windows notification from the journal server** (5L-A-2, D-397; spec §2: "toast from the journal server, no new
 * network service"). The first child process this server starts, and the only one.
 *
 * - **No dependency.** Windows PowerShell raises the toast through the WinRT API it ships with. The server runs in
 *   his own logon session (a Startup-folder shortcut, never a service), which is the only place a toast can show.
 * - **Under PowerShell's own application id**, so nothing has to be installed or registered. The price is the name
 *   on the toast: "Windows PowerShell", with the journal's name as its first line.
 * - **The words are never part of the command.** They travel in two environment variables and are set as text nodes,
 *   so no symbol or figure in an alert can be read as script or as markup.
 * - **Best effort.** A toast is shown or it is not: it is never stored, never retried, and a failure is only
 *   reported — the line on the day view is the record, and the phone push has its own (`alert_pushes`).
 * - **No timer here** (D-386): the child is given its own time limit by `spawn`.
 */
export type Toast = (title: string, text: string) => void

const POWERSHELL_APP_ID = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\\WindowsPowerShell\\v1.0\\powershell.exe'

const SCRIPT = [
  `$ErrorActionPreference = 'Stop'`,
  `[void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]`,
  `$xml = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)`,
  `$lines = $xml.GetElementsByTagName('text')`,
  `[void]$lines.Item(0).AppendChild($xml.CreateTextNode($env:HAMRAH_TOAST_TITLE))`,
  `[void]$lines.Item(1).AppendChild($xml.CreateTextNode($env:HAMRAH_TOAST_TEXT))`,
  `$toast = [Windows.UI.Notifications.ToastNotification]::new($xml)`,
  `[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('${POWERSHELL_APP_ID}').Show($toast)`,
].join('; ')

export const TOAST_TIME_LIMIT_MS = 15_000

export function createToast(report: (cause: unknown) => void = console.error): Toast {
  return (title, text) => {
    if (process.platform !== 'win32') return
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', SCRIPT], {
      windowsHide: true, stdio: 'ignore', timeout: TOAST_TIME_LIMIT_MS,
      env: { ...process.env, HAMRAH_TOAST_TITLE: title, HAMRAH_TOAST_TEXT: text },
    })
    child.on('error', (cause) => { report(new Error('the Windows notification could not be started', { cause })) })
    child.on('exit', (code) => {
      if (code !== 0) report(new Error(`the Windows notification was not shown (PowerShell exit ${String(code)})`))
    })
    child.unref()
  }
}
