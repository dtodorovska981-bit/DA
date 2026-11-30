@echo off
title DNA Lead Bot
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
echo Opening DNA Lead Bot. You can minimise this window; closing it closes the bot.
%PY% "DNA Lead Bot.pyw"
if errorlevel 1 pause
