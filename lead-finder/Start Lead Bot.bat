@echo off
title DNA Pro Plans Lead Bot
cd /d "%~dp0"
set PY=
where py >nul 2>nul && set PY=py -3
if not defined PY where python >nul 2>nul && set PY=python
if not defined PY (
  echo Python is not installed on this computer.
  echo A download page will open. Install Python, tick "Add python.exe to PATH", then double-click this file again.
  start https://www.python.org/downloads/
  pause
  exit /b
)
echo Looking for leads. The first run takes about 10 minutes. Keep this window open.
%PY% find_leads.py --open
echo.
pause
