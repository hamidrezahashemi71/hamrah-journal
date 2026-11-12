<#
.SYNOPSIS
  Puts the journal server and the MetaTrader connector in the Windows startup folder, or takes them
  out, starts them, or stops them.

.DESCRIPTION
  Two things start at logon, by the same mechanism: a shortcut in shell:startup pointing at a .vbs
  that runs a .cmd with no console window.

    the journal server   port 8787    node       always needed
    the connector        port 18813   python     only on the machine where MetaTrader is open

  Both run from the LIVE checkout, C:\Forex Trading\hamrah-live, once scripts\release.ps1 has made it
  (DEPLOY-1, D-969) - from whichever folder this is run. Before that first release, from this checkout.
  A session never runs this script, any switch of it (CLAUDE.md rule 18).

  With no switch: creates both shortcuts and starts both. Running it again replaces them.

  -Server     act on the journal server only.
  -Connector  act on the connector only. Also re-resolves the pinned interpreter.
  (neither)   act on both.

  -Remove  deletes the shortcut(s) (whatever is running keeps running until -Stop or logout).
  -Start   starts it now, hidden, without touching the shortcut.
  -Stop    stops it - do this before `pnpm dev`, which needs both ports.

  The shortcuts and scripts\connector-python.txt are generated rather than committed because they
  hold absolute paths (D-195, D-263).
  See scripts\README.md.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1
  powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1 -Stop
  powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1 -Connector -Start
#>
param(
  [switch]$Remove,
  [switch]$Start,
  [switch]$Stop,
  [switch]$Server,
  [switch]$Connector
)

$ErrorActionPreference = 'Stop'

<#
  Which checkout both services run from (DEPLOY-1, D-969).

  His journal runs from C:\Forex Trading\hamrah-live - a worktree detached at the last released commit, made by
  scripts\release.ps1 - so nothing a session leaves in the development tree reaches it. A checkout is the live one when
  it holds live.json (release.ps1 writes it last). So: this checkout if it is the live one; else its sibling hamrah-live
  once that is the live one; else this checkout, as before the cut-over. Run from either folder, every switch below acts
  on the same one. The way back to the development tree was to rename hamrah-live\live.json (scripts\README.md) - only
  while his journal still lived in hamrah-journal\data; after scripts\move-data.ps1 (D-973) that way back is gone.

  A function, so a test runs exactly this and nothing else of the script (serving-checkout.integration.test.ts).
#>
function Resolve-ServingCheckout {
  param([Parameter(Mandatory = $true)][string]$ScriptsDir)
  $own = Split-Path $ScriptsDir -Parent
  if (Test-Path -LiteralPath (Join-Path $own 'live.json')) {
    return [pscustomobject]@{ Root = $own; Why = 'this is the live checkout' }
  }
  $sibling = Join-Path (Split-Path $own -Parent) 'hamrah-live'
  if (Test-Path -LiteralPath (Join-Path $sibling 'live.json')) {
    return [pscustomobject]@{ Root = $sibling; Why = 'the live checkout, which a release made' }
  }
  return [pscustomobject]@{ Root = $own; Why = 'there is no live checkout yet, so this one, as before' }
}

$Serving = Resolve-ServingCheckout -ScriptsDir $PSScriptRoot
$Root = $Serving.Root
$Scripts = Join-Path $Root 'scripts'
Write-Host "Acting on $Root ($($Serving.Why))."
$Startup = [Environment]::GetFolderPath('Startup')
$PinFile = Join-Path $Scripts 'connector-python.txt'

# One description per thing that starts at logon. Everything below is driven by these, so the two
# never drift apart in how they are started, stopped or reported on.
$Targets = @(
  [pscustomobject]@{
    Name    = 'journal server'
    Port    = 8787
    Process = 'node'
    Hidden  = Join-Path $Scripts 'journal-server-hidden.vbs'
    Link    = Join-Path $Startup 'Hamrah Journal Server.lnk'
    Log     = Join-Path $Root 'logs\journal-server.log'
    Opens   = 'http://127.0.0.1:8787'
  },
  [pscustomobject]@{
    Name    = 'MetaTrader connector'
    Port    = 18813
    Process = 'python'
    Hidden  = Join-Path $Scripts 'connector-hidden.vbs'
    Link    = Join-Path $Startup 'Hamrah Journal Connector.lnk'
    Log     = Join-Path $Root 'logs\connector.log'
    Opens   = 'http://127.0.0.1:18813/health'
  }
)

function Select-Targets {
  if ($Server -and -not $Connector) { return $Targets | Where-Object { $_.Port -eq 8787 } }
  if ($Connector -and -not $Server) { return $Targets | Where-Object { $_.Port -eq 18813 } }
  return $Targets
}

function Get-Listener {
  param([int]$Port)
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
}

<#
  The interpreter the logon task will use, resolved once and written down.

  D-240 recorded two Pythons here and D-263 recorded that BOTH now import MetaTrader5, so the old
  "the one with the package" no longer identifies one. The candidates are tried in order and the
  first that can import the package wins; if none can, this throws rather than writing a path that
  would fail silently at logon with nothing but a line in a log.
#>
function Invoke-Quiet {
  <#
    Run a native command, return its exit code and stdout, and let a failure be an ANSWER rather
    than an error. Probing for interpreters that may not exist means most of these calls are
    expected to fail: `py -3.13` on a machine without 3.13 writes to stderr, and under this
    script's `ErrorActionPreference = 'Stop'` PowerShell 5.1 turns that into a terminating
    NativeCommandError even though the exit code is all we wanted to read.
  #>
  param([string]$Exe, [string[]]$CmdArgs)
  $prior = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $out = & $Exe @CmdArgs 2>$null
    return [pscustomobject]@{ Code = $LASTEXITCODE; Out = ($out | Out-String).Trim() }
  } catch {
    return [pscustomobject]@{ Code = 1; Out = '' }
  } finally {
    $ErrorActionPreference = $prior
  }
}

function Resolve-ConnectorPython {
  $candidates = @()
  foreach ($launcher in @('-3.12', '-3.13', '-3.14')) {
    $found = Invoke-Quiet 'py' @($launcher, '-c', 'import sys; print(sys.executable)')
    if ($found.Code -eq 0 -and $found.Out) { $candidates += $found.Out }
  }
  $onPath = (Get-Command python -ErrorAction SilentlyContinue).Source
  if ($onPath) { $candidates += $onPath }

  $tried = @()
  foreach ($exe in ($candidates | Select-Object -Unique)) {
    $tried += $exe
    if ((Invoke-Quiet $exe @('-c', 'import MetaTrader5')).Code -eq 0) { return $exe }
  }
  throw "No Python with the MetaTrader5 package. Tried: $(if ($tried) { $tried -join ', ' } else { 'nothing - the py launcher found no runtimes and python is not on PATH' }). Install it with: py -3.12 -m pip install MetaTrader5"
}

function Set-ConnectorPin {
  $exe = Resolve-ConnectorPython
  # No BOM and no trailing newline: connector.cmd reads this with `set /p`, which would carry either
  # straight into the path it then tries to run.
  [IO.File]::WriteAllText($PinFile, $exe, [Text.UTF8Encoding]::new($false))
  $version = (Invoke-Quiet $exe @('-c', 'import sys; print(sys.version.split()[0])')).Out
  Write-Host "Pinned the connector to Python $version at $exe"
}

function Stop-Target {
  param($Target)
  $listener = Get-Listener -Port $Target.Port
  if ($null -eq $listener) {
    Write-Host "Nothing is listening on port $($Target.Port) - the $($Target.Name) is not running."
    return
  }
  $process = Get-Process -Id $listener.OwningProcess
  # Only ever the expected image: anything else on this port is not ours to stop.
  if ($process.ProcessName -ne $Target.Process) {
    throw "Port $($Target.Port) is held by '$($process.ProcessName)' (pid $($process.Id)), not $($Target.Process). Not stopping it."
  }
  Stop-Process -Id $process.Id
  Write-Host "Stopped the $($Target.Name) (pid $($process.Id))."
}

function Start-Target {
  param($Target)
  if ($null -ne (Get-Listener -Port $Target.Port)) {
    Write-Host "Something is already listening on port $($Target.Port) - the $($Target.Name) is probably running. $($Target.Opens)"
    return
  }
  if ($Target.Port -eq 8787 -and -not (Test-Path (Join-Path $Root 'dist\index.html'))) {
    throw "No built app at $Root\dist\index.html. Run 'pnpm build' first."
  }
  if ($Target.Port -eq 18813 -and -not (Test-Path $PinFile)) {
    throw "No interpreter pinned. Run: install-startup.ps1 -Connector"
  }
  # wscript hands this shell's environment on: his journal must never inherit a test's journal or port from it
  # (data-integrity-reviewer N1, D-969). Removed from this script's own process only.
  foreach ($name in @('HAMRAH_DATA_ROOT', 'PORT')) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
  Start-Process -FilePath 'wscript.exe' -ArgumentList "`"$($Target.Hidden)`""
  Write-Host "Started the $($Target.Name). $($Target.Opens)  (log: $($Target.Log))"
  # A start never upgrades the journal (D-294), so a pending migration makes the server refuse and exit,
  # silently, behind wscript. Said once here so he is never stuck (D-309) - a line, not a probe.
  if ($Target.Port -eq 8787) {
    Write-Host "If the journal does not come up, read that log: a refusal is written there by name, with what to run."
  }
}

$chosen = Select-Targets

if ($Stop) { foreach ($t in $chosen) { Stop-Target $t }; return }

if ($Start) {
  if ($chosen.Port -contains 18813 -and -not (Test-Path $PinFile)) { Set-ConnectorPin }
  foreach ($t in $chosen) { Start-Target $t }
  return
}

if ($Remove) {
  foreach ($t in $chosen) {
    if (Test-Path $t.Link) {
      Remove-Item $t.Link
      Write-Host "Removed $($t.Link)"
    } else {
      Write-Host "No shortcut at $($t.Link)"
    }
  }
  return
}

if ($chosen.Port -contains 18813) { Set-ConnectorPin }

foreach ($t in $chosen) {
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($t.Link)
  $shortcut.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
  $shortcut.Arguments = "`"$($t.Hidden)`""
  $shortcut.WorkingDirectory = $Scripts
  $shortcut.Description = "Starts the Hamrah $($t.Name) at logon (scripts\README.md)"
  $shortcut.Save()
  Write-Host "Created $($t.Link)"
}

foreach ($t in $chosen) { Start-Target $t }
