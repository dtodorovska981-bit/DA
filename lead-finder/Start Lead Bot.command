#!/bin/bash
cd "$(dirname "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python is not installed. A download page will open. Install it, then double-click this file again."
  open https://www.python.org/downloads/
  read -r -p "Press Enter to close."
  exit
fi
python3 -m pip install --quiet --user certifi >/dev/null 2>&1
python3 "DNA Lead Bot.pyw" || read -r -p "The bot could not start. Press Enter to close."
