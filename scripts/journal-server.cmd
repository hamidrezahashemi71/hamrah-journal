@echo off
rem The journal server for daily use: the built app and the API on http://127.0.0.1:8787.
rem What this is, and how it is started at logon: scripts\README.md.
rem
rem No `--watch`, on purpose: under `node --watch` saving a .sql file migrated the real journal (11b).
rem That stays a development hazard only. To update, run `pnpm build` and restart this.

cd /d "%~dp0.."
if not exist logs mkdir logs

echo.>> logs\journal-server.log
echo === %DATE% %TIME% starting ===>> logs\journal-server.log
node server/main.ts --client dist >> logs\journal-server.log 2>&1
echo === %DATE% %TIME% exited with %ERRORLEVEL% ===>> logs\journal-server.log
