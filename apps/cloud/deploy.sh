#!/bin/bash
# Deploys the cloud half to your own Cloudflare account and connects this copy of Opal to it. Opal runs this
# itself from Settings; it is here for anyone who prefers a terminal. No Docker: each helper's machine starts
# from Cloudflare's own plain image and builds itself the first time it wakes. It asks for nothing: Cloudflare's
# sign-in opens in the browser, and model keys are sent by Opal from its own settings, never typed here.
# `deploy.sh update` is what Update in Settings runs: the same deploy, for a worker that is already there. It stops
# sooner than make a new token or vault key.
set -euo pipefail
MODE="${1:-}"
cd "$(dirname "$0")"
ROOT="$(cd ../.. && pwd)"
SECRETS=".secrets.env"

say() { printf '\n== %s\n' "$1"; }
stop() { printf '\nStopped: %s\n' "$1" >&2; exit 1; }
cleanup() { rm -f "$SECRETS"; }
trap cleanup EXIT

say "Cloudflare sign-in"
# `wrangler whoami` exits 0 even when signed out, so its JSON is what tells.
signed_in() { npx wrangler whoami --json 2>/dev/null | grep -Eq '"loggedIn": *true'; }
signed_in || npx wrangler login
signed_in || stop "Not signed in to Cloudflare."
echo "Signed in."

say "Storage for the helpers' workspaces"
if npx wrangler r2 bucket list 2>/dev/null | grep -q "egg-workspaces"; then
  echo "The bucket is already there."
else
  npx wrangler r2 bucket create egg-workspaces || stop "Could not create the storage bucket. R2 has to be turned on for the account first (Cloudflare dashboard, R2), and the machines need the Workers Paid plan."
fi

# The vault key must never change once set: what it locked could not be opened again. So secrets are made once.
first=1
if npx wrangler secret list 2>/dev/null | grep -q "EGG_VAULT_KEY"; then first=0; fi
if [ "$MODE" = update ] && [ "$first" = 1 ]; then
  stop "The worker's secrets could not be read, so nothing was changed. Try again."
fi
token=""
args=()
if [ "$first" = 1 ]; then
  say "Secrets"
  token="$(openssl rand -hex 32)"
  (umask 077; printf 'EGG_CLOUD_TOKEN=%s\nEGG_VAULT_KEY=%s\n' "$token" "$(openssl rand -hex 32)" > "$SECRETS")
  args=(--secrets-file "$SECRETS")
else
  echo "Secrets are already set on the worker. They are left as they are."
fi

say "Deploying"
# Which build this is: a hash of the files the worker is made from. The worker says it back, and Opal offers Update
# when the two differ (plan/09-cloud-halves.md).
build="$(node -e 'import(process.argv[1]).then((m) => console.log(m.cloudBuild()))' "$ROOT/apps/daemon/src/cloud/build.ts")"
[ -n "$build" ] || stop "Could not tell which build this is."
out="$(mktemp)"
npx wrangler deploy --var "EGG_BUILD:$build" ${args[@]+"${args[@]}"} 2>&1 | tee "$out"
url="$(grep -Eo 'https://[a-z0-9.-]+\.workers\.dev' "$out" | head -1 || true)"
rm -f "$out"
[ -n "$url" ] || stop "The deploy did not finish with an address. Read what it printed above."

if [ "$first" = 1 ]; then
  say "Connecting this copy of Opal"
  # Written by Opal's own code, into this copy's own settings, so the token is never printed.
  EGG_CLOUD_URL="$url" EGG_CLOUD_SECRET="$token" node -e 'import(process.argv[1]).then((m) => { m.saveKeys({ cloudUrl: process.env.EGG_CLOUD_URL, cloudToken: process.env.EGG_CLOUD_SECRET }); console.log(m.IN_USE ? "Saved for the copy in use." : "Saved for this staging copy only. Run this from the folder in use to connect that one."); })' "$ROOT/apps/daemon/src/config.ts"
  code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$url/vault" || true)"
  [ "$code" = 200 ] && echo "The worker answers at $url" || echo "The worker is deployed at $url but did not answer yet (HTTP $code). Give it a minute."
else
  # The secrets were made by an earlier run, perhaps from the other copy of Opal. Its saved connection is reused.
  node -e 'import(process.argv[1]).then(async (m) => {
    const fs = await import("node:fs"); const path = await import("node:path");
    if (m.loadKeys().cloudToken) { console.log("Deployed again. This copy of Opal was already connected."); return; }
    const root = process.argv[2];
    const others = [path.join(root, ".staging", "config", "keys.json"), path.join(root, "..", path.basename(root).replace(/ IN USE$/, ""), ".staging", "config", "keys.json"), path.join(process.env.HOME, ".egg", "keys.json")];
    for (const file of others) { try { const k = JSON.parse(fs.readFileSync(file, "utf8")); if (k.cloudToken && k.cloudUrl) { m.saveKeys({ cloudUrl: k.cloudUrl, cloudToken: k.cloudToken }); console.log("Connected this copy of Opal, using the connection the other copy saved."); return; } } catch {} }
    console.log("Deployed again, but this copy of Opal is not connected and no saved connection was found.");
  })' "$ROOT/apps/daemon/src/config.ts" "$ROOT"
fi

printf '\nDone. Stop Opal and start it again so it picks up the connection.\n'
