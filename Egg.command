#!/bin/zsh -l
# Starts Egg from this folder and opens it in Chrome. Double-click it in Finder.
cd "$(dirname "$0")"
command -v pnpm >/dev/null || source ~/.zshrc 2>/dev/null
if [ -f .egg-in-use ]; then PORT=4317; else PORT=4318; fi
PORT=${EGG_PORT:-$PORT}
URL="http://127.0.0.1:$PORT"
show() { open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL"; }
# Already running: just show it.
if lsof -iTCP:$PORT -sTCP:LISTEN -n -P >/dev/null 2>&1; then show; exit 0; fi
[ -d node_modules ] || pnpm install --frozen-lockfile
[ -f apps/web/dist/index.html ] || pnpm build
(sleep 2; show) &
exec pnpm start
