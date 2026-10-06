@echo off
rem The MetaTrader connector for daily use: a loopback, read-only, GET-only sidecar on
rem http://127.0.0.1:18813. What this is, and how it is started at logon: scripts\README.md.
rem
rem It reads the terminal that is already open and logged in. It never starts one, and it can
rem never place an order - the read-only guard refuses the surface outright (D-236, D-239).
rem
rem ## Why the interpreter comes out of a file
rem
rem Not `python`, on purpose. D-240 recorded two Pythons on this machine and D-263 recorded that
rem BOTH now carry the MetaTrader5 package, so "the one with the package" no longer names one and
rem whatever `python` happens to resolve to at logon is not a decision anybody made.
rem
rem install-startup.ps1 resolves one interpreter, checks it can import MetaTrader5, and writes its
rem absolute path here. The file is generated rather than committed for the same reason the .lnk is:
rem it holds an absolute, machine-specific path (D-195).

cd /d "%~dp0.."
if not exist logs mkdir logs

set "PinFile=%~dp0connector-python.txt"
if not exist "%PinFile%" (
  echo No interpreter pinned at %PinFile%. Run scripts\install-startup.ps1 -Connector first.>> logs\connector.log
  exit /b 1
)
set /p Python=<"%PinFile%"

if not exist "%Python%" (
  echo Pinned interpreter %Python% is gone. Run scripts\install-startup.ps1 -Connector again.>> logs\connector.log
  exit /b 1
)

echo.>> logs\connector.log
echo === %DATE% %TIME% starting with %Python% ===>> logs\connector.log
cd /d "%~dp0..\connector\src"
"%Python%" -m hamrah_journal_connector run >> "%~dp0..\logs\connector.log" 2>&1
echo === %DATE% %TIME% exited with %ERRORLEVEL% ===>> "%~dp0..\logs\connector.log"
