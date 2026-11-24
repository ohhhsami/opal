# Egg cloud

Gives each automated hatchling its own computer, in your own Cloudflare account. Spec: `plan/09-cloud-halves.md`.

## Deploy

Needs the Workers Paid plan, and Docker running (the deploy builds `container/Dockerfile`).

```sh
cd apps/cloud
npx wrangler login
npx wrangler r2 bucket create egg-workspaces
printf 'EGG_CLOUD_TOKEN=%s\nEGG_VAULT_KEY=%s\nANTHROPIC_API_KEY=%s\n' \
  "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" "PASTE-YOUR-ANTHROPIC-KEY" > .secrets.env
npx wrangler deploy --secrets-file .secrets.env
```

Paste two values into Egg's settings:
1. **Worker URL**: printed by the deploy, like `https://egg-cloud.<you>.workers.dev`.
2. **Token**: the `EGG_CLOUD_TOKEN` value in `.secrets.env`.

Then delete `.secrets.env`. Change a secret later with `npx wrangler secret put NAME`. Never change `EGG_VAULT_KEY`: the vault cannot be read without it. Model, machine size and install hosts are `vars` in `wrangler.jsonc`.

Local: `cp .dev.vars.example .dev.vars && npx wrangler dev` (Docker needed). Tests: `pnpm --filter @egg/cloud test`.

## Cost

About $1 to $3 a month per hatchling active 30 minutes a day, on top of the $5 Workers Paid plan. A sleeping machine costs nothing. Model usage is billed by Anthropic, per run.
