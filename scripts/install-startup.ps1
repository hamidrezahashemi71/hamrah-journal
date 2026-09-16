<#
.SYNOPSIS
  Puts the journal server in the Windows startup folder, or takes it out, starts it, or stops it.

.DESCRIPTION
  With no switch: creates "Hamrah Journal Server.lnk" in shell:startup, pointing at
  journal-server-hidden.vbs, and starts the server now. Running it again replaces the same shortcut.

  -Remove  deletes the shortcut (the server keeps running until -Stop or logout).
  -Start   starts the server now, hidden, without touching the shortcut.
  -Stop    stops the process listening on port 8787 - do this before `pnpm dev`, which needs the port.

  The shortcut is generated rather than committed because a .lnk holds absolute paths.
  See scripts\README.md.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\install-startup.ps1
#>
param(
  [switch]$Remove,
  [switch]$Start,
  [switch]$Stop
)

$ErrorActionPreference = 'Stop'

$Port = 8787
$Hidden = Join-Path $PSScriptRoot 'journal-server-hidden.vbs'
$Startup = [Environment]::GetFolderPath('Startup')
$Link = Join-Path $Startup 'Hamrah Journal Server.lnk'
$Dist = Join-Path (Split-Path $PSScriptRoot -Parent) 'dist\index.html'

function Get-Listener {
  Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
}

function Stop-Journal {
  $listener = Get-Listener
  if ($null -eq $listener) {
    Write-Host "Nothing is listening on port $Port."
    return
  }
  $process = Get-Process -Id $listener.OwningProcess
  # Only ever a node process: anything else on this port is not ours to stop.
  if ($process.ProcessName -ne 'node') {
    throw "Port $Port is held by '$($process.ProcessName)' (pid $($process.Id)), not node. Not stopping it."
  }
  Stop-Process -Id $process.Id
  Write-Host "Stopped the journal server (pid $($process.Id))."
}

function Start-Journal {
  if ($null -ne (Get-Listener)) {
    Write-Host "Something is already listening on port $Port - the server is probably running. Open http://127.0.0.1:$Port"
    return
  }
  if (-not (Test-Path $Dist)) {
    throw "No built app at $Dist. Run 'pnpm build' first."
  }
  Start-Process -FilePath 'wscript.exe' -ArgumentList "`"$Hidden`""
  Write-Host "Started. Open http://127.0.0.1:$Port  (log: logs\journal-server.log)"
}

if ($Stop) { Stop-Journal; return }
if ($Start) { Start-Journal; return }

if ($Remove) {
  if (Test-Path $Link) {
    Remove-Item $Link
    Write-Host "Removed $Link"
  } else {
    Write-Host "No shortcut at $Link"
  }
  return
}

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($Link)
$shortcut.TargetPath = Join-Path $env:WINDIR 'System32\wscript.exe'
$shortcut.Arguments = "`"$Hidden`""
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.Description = 'Starts the Hamrah journal server at logon (scripts\README.md)'
$shortcut.Save()
Write-Host "Created $Link"

Start-Journal
