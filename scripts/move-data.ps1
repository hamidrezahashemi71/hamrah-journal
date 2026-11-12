<#
.SYNOPSIS
  Moves his journal out of the development tree: C:\Forex Trading\hamrah-journal\data -> C:\Forex Trading\hamrah-data
  (item 00, D-973). Run once, from the development folder (hamrah-journal), when flat.

.DESCRIPTION
  Every check comes first, and a refusal stops nothing:

    - his journal runs from hamrah-live, on the folder hamrah-live\live.json names;
    - MetaTrader shows no open position and no pending order (and when the connector cannot tell, that is a refusal);
    - nothing a move would create is there already (hamrah-data, hamrah-data.copying, data.moved-<day>);
    - git ignores data.moved-<day> in hamrah-journal, and the volume has room for the copy.

  Then: stop both -> fold the WAL into hamrah.db and run PRAGMA integrity_check -> rename data to data.moved-<day> ->
  COPY it to hamrah-data (never a move, never a delete) -> compare every file (count, size, sha256) -> live.json names
  hamrah-data (the old text kept as live.json.before-move) -> start both -> both health answers.

  Up to the start, any failure puts everything back by itself and starts both on the old folder. After the start nothing
  is put back; it prints what state it reached and the way back (scripts\README.md, "Moving the data").

  -Check runs every check and prints the plan, and stops, copies and renames nothing.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\move-data.ps1 -Check
  powershell -ExecutionPolicy Bypass -File scripts\move-data.ps1
#>
param(
  [switch]$Check
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path $PSScriptRoot -Parent
$arguments = @((Join-Path $Root 'server\deploy\move-data-cli.ts'))
if ($Check) { $arguments += '--check' }

Push-Location $Root
try {
  & node @arguments
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}
exit $code
