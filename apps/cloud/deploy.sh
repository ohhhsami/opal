#!/bin/bash
# Deploys the cloud half to your own Cloudflare account and connects this copy of Egg to it. No Docker: each
# hatchling's machine starts from Cloudflare's own plain image and builds itself the first time it wakes.
# Run it in a terminal: it signs you in to Cloudflare in your browser and asks for your Anthropic key. The key
# goes straight to your Cloudflare account. It is never shown, logged or kept on this computer.
# EGG_MODEL_KEY_LATER=1 deploys without asking for the key; set it afterwards with
#   npx wrangler secret put ANTHROPIC_API_KEY
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../.. && pwd)"
SECRETS=".secrets.env"

say() { printf '\n== %s\n' "$1"; }
stop() { printf '\nStopped: %s\n' "$1" >&2; exit 1; }
cleanup() { rm -f "$SECRETS"; }
trap cleanup EXIT

say "Cloudflare sign-in"
npx wrangler whoami >/dev/null 2>&1 || npx wrangler login
npx wrangler whoami >/dev/null 2>&1 || stop "Not signed in to Cloudflare."
echo "Signed in."

say "Storage for the hatchlings' workspaces"
if npx wrangler r2 bucket list 2>/dev/null | grep -q "egg-workspaces"; then
  echo "The bucket is already there."
else
  npx wrangler r2 bucket create egg-workspaces || stop "Could not create the storage bucket. R2 has to be turned on for the account first (Cloudflare dashboard, R2), and the machines need the Workers Paid plan."
fi

# The vault key must never change once set: what it locked could not be opened again. So secrets are made once.
first=1
if npx wrangler secret list 2>/dev/null | grep -q "EGG_VAULT_KEY"; then first=0; fi
token=""
args=()
if [ "$first" = 1 ]; then
  say "Secrets"
  if [ "${EGG_MODEL_KEY_LATER:-}" = 1 ]; then
    key="not-set-yet"
    echo "Deploying without the Anthropic key. Hatchlings cannot think until it is set."
  else
    printf 'Paste your Anthropic API key and press Return (nothing is shown as you paste): '
    read -rs key
    echo
    [ -n "$key" ] || stop "No key was given."
  fi
  token="$(openssl rand -hex 32)"
  (umask 077; printf 'EGG_CLOUD_TOKEN=%s\nEGG_VAULT_KEY=%s\nANTHROPIC_API_KEY=%s\n' "$token" "$(openssl rand -hex 32)" "$key" > "$SECRETS")
  unset key
  args=(--secrets-file "$SECRETS")
else
  echo "Secrets are already set on the worker. They are left as they are."
fi

say "Deploying"
out="$(mktemp)"
npx wrangler deploy ${args[@]+"${args[@]}"} 2>&1 | tee "$out"
url="$(grep -Eo 'https://[a-z0-9.-]+\.workers\.dev' "$out" | head -1 || true)"
rm -f "$out"
[ -n "$url" ] || stop "The deploy did not finish with an address. Read what it printed above."

if [ "$first" = 1 ]; then
  say "Connecting this copy of Egg"
  # Written by Egg's own code, into this copy's own settings, so the token is never printed.
  EGG_CLOUD_URL="$url" EGG_CLOUD_SECRET="$token" node -e 'import(process.argv[1]).then((m) => { m.saveKeys({ cloudUrl: process.env.EGG_CLOUD_URL, cloudToken: process.env.EGG_CLOUD_SECRET }); console.log(m.IN_USE ? "Saved for the copy in use." : "Saved for this staging copy only. Run this from the folder in use to connect that one."); })' "$ROOT/apps/daemon/src/config.ts"
  code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $token" "$url/vault" || true)"
  [ "$code" = 200 ] && echo "The worker answers at $url" || echo "The worker is deployed at $url but did not answer yet (HTTP $code). Give it a minute."
else
  # The secrets were made by an earlier run, perhaps from the other copy of Egg. Its saved connection is reused.
  node -e 'import(process.argv[1]).then(async (m) => {
    const fs = await import("node:fs"); const path = await import("node:path");
    if (m.loadKeys().cloudToken) { console.log("Deployed again. This copy of Egg was already connected."); return; }
    const root = process.argv[2];
    const others = [path.join(root, ".staging", "config", "keys.json"), path.join(root, "..", path.basename(root).replace(/ IN USE$/, ""), ".staging", "config", "keys.json"), path.join(process.env.HOME, ".egg", "keys.json")];
    for (const file of others) { try { const k = JSON.parse(fs.readFileSync(file, "utf8")); if (k.cloudToken && k.cloudUrl) { m.saveKeys({ cloudUrl: k.cloudUrl, cloudToken: k.cloudToken }); console.log("Connected this copy of Egg, using the connection the other copy saved."); return; } } catch {} }
    console.log("Deployed again, but this copy of Egg is not connected and no saved connection was found.");
  })' "$ROOT/apps/daemon/src/config.ts" "$ROOT"
fi

printf '\nDone. Stop Egg and start it again so it picks up the connection.\n'
