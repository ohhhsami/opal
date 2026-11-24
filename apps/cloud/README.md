# Egg cloud

Gives each automated hatchling its own computer, in your own Cloudflare account. Spec: `plan/09-cloud-halves.md`.

## Deploy

Needs a Cloudflare account on the Workers Paid plan with R2 turned on, and an Anthropic API key. No Docker: nothing is built on your computer. Run this in a terminal, from the folder of the copy of Egg you use:

```sh
pnpm cloud:deploy
```

It signs you in to Cloudflare in your browser, creates the workspace bucket, asks for your Anthropic key without showing it, makes the two secrets Egg needs, deploys, and saves the worker's address and token into that copy of Egg. Then restart Egg. Running it again deploys new code and leaves the secrets alone.

Each hatchling's machine starts from Cloudflare's plain managed image (`cloudflare/debian-trixie`) and builds itself the first time it wakes, with `container/bootstrap.sh`: a few minutes, once. It is then snapshotted, so later wakes take seconds. After changing anything under `container/`, run `pnpm --filter @egg/cloud embed`; the changed recipe makes every machine rebuild on its next wake.

Change a secret later with `npx wrangler secret put NAME` in this folder. Never change `EGG_VAULT_KEY`: the vault cannot be read without it. Model, machine size and install hosts are `vars` in `wrangler.jsonc`.

Local: `cp .dev.vars.example .dev.vars && npx wrangler dev`. Machines only run in Cloudflare, so this is for the routes and stores. Tests: `pnpm --filter @egg/cloud test`.

## Cost

About $1 to $3 a month per hatchling active 30 minutes a day, on top of the $5 Workers Paid plan. A sleeping machine costs nothing. Model usage is billed by Anthropic, per run.
