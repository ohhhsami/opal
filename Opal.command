#!/bin/zsh -l
# Starts Opal from this folder and opens it in the default browser if Chrome-based, else Chrome. Double-click it in Finder.
# What Opal needs is checked first: anything this Mac lacks is named and fetched, the newest of each, into .runtime,
# and Opal starts only once all of it is there (scripts/ready.ts, plan/53-mac-app.md).
cd "$(dirname "$0")"
command -v node >/dev/null || source ~/.zshrc 2>/dev/null
if [ -f .egg-in-use ]; then PORT=4317; else PORT=4318; fi
PORT=${EGG_PORT:-$PORT}
URL="http://127.0.0.1:$PORT"
RT="$PWD/.runtime"
# Chrome-based default browser: use it. Anything else: Chrome, which the 3D room needs (HTML-in-Canvas).
default_browser() { osascript -l JavaScript -e 'ObjC.import("AppKit"); const u=$.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("https://")); u ? $.NSBundle.bundleWithURL(u).bundleIdentifier.js : ""' 2>/dev/null; }
show() {
  [ -n "$OPAL_NO_BROWSER" ] && return
  case "$(default_browser)" in
    com.google.Chrome*|org.chromium.*|com.brave.Browser*|com.microsoft.edgemac*|company.thebrowser.*|com.vivaldi.*|com.operasoftware.*) open "$URL" ;;
    *) open -a "Google Chrome" "$URL" 2>/dev/null || open "$URL" ;;
  esac
}
# Already running: just show it.
if lsof -iTCP:$PORT -sTCP:LISTEN -n -P >/dev/null 2>&1; then show; exit 0; fi

# Node runs the check itself, so it comes first: the Mac's own when new enough, else Opal's, else the newest stable.
NEED=$(sed -nE 's/.*"node": *">=([0-9]+).*/\1/p' package.json); NEED=${NEED:-26}
node_ok() { [ -x "$1" ] && [ "$("$1" -p 'process.versions.node.split(".")[0]' 2>/dev/null)" -ge "$NEED" ] 2>/dev/null; }
get_node() {
  local arch=$(uname -m) base=https://nodejs.org/dist/latest line sha name v file pct
  [ "$arch" = x86_64 ] && arch=x64
  line=$(curl -fsSL "$base/SHASUMS256.txt" | grep -E "  node-v[0-9.]+-darwin-$arch\.tar\.gz\$") || return 1
  sha=${line%% *}; name=${line##* }; v=${${name#node-v}%%-darwin*}; file="$RT/downloads/$name"
  mkdir -p "$RT/downloads" || return 1
  curl -fL --progress-bar -o "$file" "$base/$name" 2>&1 | while IFS= read -r -d $'\r' line; do
    pct=${${line##* }%%.*}; [[ $pct == <-> ]] && printf '\rSetting up Node  %3d%%' "$pct"
  done
  [ "${pipestatus[1]}" = 0 ] || return 1
  printf '\n'
  [ "$(shasum -a 256 "$file" | cut -d' ' -f1)" = "$sha" ] || { echo "Node's download is not the file expected"; return 1; }
  rm -rf "$RT/node-$v.part" && mkdir -p "$RT/node-$v.part" && tar -xzf "$file" -C "$RT/node-$v.part" --strip-components 1 || return 1
  rm -rf "$RT/node-$v" && mv "$RT/node-$v.part" "$RT/node-$v" && ln -sfn "node-$v" "$RT/node" && rm -f "$file"
}
NODE=$(command -v node)
node_ok "$NODE" || NODE="$RT/node/bin/node"
if ! node_ok "$NODE"; then
  echo "Missing  Node"
  get_node && node_ok "$NODE" || { printf '\nCould not get Node. Opal did not start. Open Opal.command again to try again.\n'; exit 1; }
fi

# The rest: pnpm, git, Chrome, the packages and the page. Nothing starts unless they are all there.
"$NODE" scripts/ready.ts || exit 1
source "$RT/env.sh"
"$OPAL_NODE" scripts/ready.ts --refresh >/dev/null 2>&1 &!
(sleep 2; show) &
exec "$OPAL_NODE" apps/daemon/src/main.ts --serve-web
