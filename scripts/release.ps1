<#
.SYNOPSIS
  Releases one commit to his journal: the live checkout C:\Forex Trading\hamrah-live is moved to it, and both services
  are started from there (DEPLOY-1, D-971).

.DESCRIPTION
  Run it from the development folder (hamrah-journal). Every check comes first, and a refusal stops nothing:

    - the commit's own tree must have a green `pnpm verify` recorded;
    - MetaTrader must show no open position and no pending order (or say -AllowOpenPositions) - and when the
      connector cannot tell, that counts as "cannot tell", not as "flat";
    - his journal must not be ahead of the commit (a rollback needs the pre-migration image put back first);
    - hamrah-live must hold nothing a release did not put there.

  Then: stop both -> check out the commit in hamrah-live -> install and build only if needed -> pnpm db:migrate there
  (the pre-migration image first, and named) -> the simulator's journal too, if there is one -> start both -> print
  both health answers. The first release creates hamrah-live (a git worktree), builds it, and re-points both startup
  shortcuts at it.

  The way back is a release of the commit before, with the image put back first if this one migrated:
  scripts\README.md, "Going back".

  -Check runs every check and prints the plan, and stops, checks out and migrates nothing.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\release.ps1 a1b2c3d -Check
  powershell -ExecutionPolicy Bypass -File scripts\release.ps1 a1b2c3d
  powershell -ExecutionPolicy Bypass -File scripts\release.ps1 a1b2c3d -AllowOpenPositions
#>
param(
  [Parameter(Mandatory = $true, Position = 0)][string]$Commit,
  [switch]$AllowOpenPositions,
  [switch]$Check
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path $PSScriptRoot -Parent
$arguments = @((Join-Path $Root 'server\deploy\release-cli.ts'), $Commit)
if ($AllowOpenPositions) { $arguments += '--allow-open-positions' }
if ($Check) { $arguments += '--check' }

Push-Location $Root
try {
  & node @arguments
  $code = $LASTEXITCODE
} finally {
  Pop-Location
}
exit $code
