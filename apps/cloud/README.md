# Egg cloud

Gives each automated hatchling its own computer, in your own Cloudflare account. Spec: `plan/09-cloud-halves.md`.

## Deploy

Needs a Cloudflare account on the Workers Paid plan with R2 turned on. No Docker, and no key typed anywhere.

In Egg: Settings, Cloud, Set up. Egg signs you in to Cloudflare in your browser, creates the workspace bucket, makes the two secrets it needs, deploys, and connects itself. The model keys are the ones in Settings: Egg sends them to the worker.

Later, when this copy of Egg carries a newer worker than the one deployed, the same row offers Update. It deploys again and keeps the address, the token and the vault key.

From a terminal, the same thing: `pnpm cloud:deploy`, in the folder of the copy of Egg you use. Running it again deploys new code and leaves the secrets alone.

## A subscription instead of a key

**Claude, once for every hatchling.** In Egg: Settings, Claude subscription, Get token. A terminal there runs Anthropic's own `claude setup-token`. Approve in your browser, and when the token is on the screen choose Use this token. Every cloud hatchling then thinks with your subscription. The token is kept in the worker and never enters a machine.

**On one machine only.** A hatchling's page has a Terminal tab: a real terminal on its machine. The Claude and ChatGPT buttons there run that agent's own sign-in for that machine alone. ChatGPT on a personal plan can only be done this way: OpenAI does not allow one sign-in to be shared across machines.

A sign-in on a machine comes first, then the subscription token, then a key.

Each hatchling's machine starts from Cloudflare's plain managed image (`cloudflare/debian-trixie`) and builds itself the first time it wakes, with `container/bootstrap.sh`: a few minutes, once. It is then snapshotted, so later wakes take seconds. After changing anything under `container/`, run `pnpm --filter @egg/cloud embed`; the changed recipe makes every machine rebuild on its next wake.

Never change `EGG_VAULT_KEY`: the vault and the model keys cannot be read without it. Model, machine size and install hosts are `vars` in `wrangler.jsonc`.

Local: `cp .dev.vars.example .dev.vars && npx wrangler dev`. Machines only run in Cloudflare, so this is for the routes and stores. Tests: `pnpm --filter @egg/cloud test`.

## Cost

About $1 to $3 a month per hatchling active 30 minutes a day, on top of the $5 Workers Paid plan. A sleeping machine costs nothing. Model usage is billed by Anthropic, per run.
