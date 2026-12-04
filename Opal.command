#!/bin/zsh -l
# Starts Opal from this folder and opens it in the default browser if Chrome-based, else Chrome. Double-click it in Finder.
cd "$(dirname "$0")"
command -v pnpm >/dev/null || source ~/.zshrc 2>/dev/null
if [ -f .egg-in-use ]; then PORT=4317; else PORT=4318; fi
PORT=${EGG_PORT:-$PORT}
URL="http://127.0.0.1:$PORT"
# Chrome-based default browser: use it. Anything else: Chrome, which the 3D room needs (HTML-in-Canvas).
default_browser() { osascript -l JavaScript -e 'ObjC.import("AppKit"); const u=$.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("https://")); u ? $.NSBundle.bundleWithURL(u).bundleIdentifier.js : ""' 2>/dev/null; }
show() {
  case "$(default_browser)" in
    com.google.Chrome*|org.chromium.*|com.brave.Browser*|com.microsoft.edgemac*|company.thebrowser.*|com.vivaldi.*|com.operasoftware.*) open "$URL" ;;
    *) open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL" ;;
  esac
}
# Already running: just show it.
if lsof -iTCP:$PORT -sTCP:LISTEN -n -P >/dev/null 2>&1; then show; exit 0; fi
[ -d node_modules ] || pnpm install --frozen-lockfile
[ -f apps/web/dist/index.html ] || pnpm build
(sleep 2; show) &
exec pnpm start
