#!/bin/bash
cd "$(dirname "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python is not installed. A download page will open. Install it, then double-click this file again."
  open https://www.python.org/downloads/
  read -r -p "Press Enter to close."
  exit
fi
python3 -m pip install --quiet --user certifi >/dev/null 2>&1
echo "Looking for leads. The first run takes about 10 minutes. Keep this window open."
python3 find_leads.py --open
read -r -p "Done. Press Enter to close."
