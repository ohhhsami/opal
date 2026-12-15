# 50 Shared reach

The owner, 2026-12-15 (E8, E15, E16). Signing in to Opal opens every cloud feature, including Apps, with no Cloudflare account of one's own. Publishing and the passkey are in [34-publishing.md](34-publishing.md). A personal deployment remains optional.

## Access

- Before linking, a copy can connect catalog apps, Composio, contacts and chat apps other than email and calls. The Mac answers messages. Local setup works without signing in.
- Once linked, the same copy also has website sessions, the wallet, the vault, model keys, email, calls, voice notes, Opal's cloud half, helper and keeper computers, private links, app events and signed webhooks. Each provider still uses the owner's own account or credentials. Each action keeps its usual approval, scope and limits.
- `LocalHalf.connected` means a personal worker or a linked account on the shared worker. `own` identifies a personal deployment for updates, routing and storage labels. `Reach` uses the linked account for Apps and chat too. A write starts the nudge socket. A private link's tunnel carries the same authentication.
- Shared computers use the existing five-computer limit per account. Each helper has its own object and files named `<copy id>-<helper id>`. Its Hub supplies its keys. It never borrows the host's model key.

## Isolation

- The Mac makes a random `egc_` copy key. The first 16 bytes of the SHA-256 of `egg-copy-v1:` and the key, in hex, name the copy. Only the bearer determines its Hub, `c:<id>`. The deployment's own token uses `egg`.
- A linked Mac sends a full session in `x-egg-session` alongside that key. The worker verifies the session and pins the copy to that account on first authenticated use. The Hub then refuses both anonymous access and a different account, even with the same key. The public catalog needs no Hub.
- Sign-out parks the key locally. Returning to the account restores its copy. A new account can adopt previously unlinked connections. Shared website sign-ins use a separate Chrome profile for each account. The Mac's workspace and local model settings still belong to that installation.
- The worker seals credentials, website sessions and payment cards in the selected Hub. Its operator controls the sealing key. Apps and Wallet say when the shared cloud is used. A shared card's security code is entered at checkout ([44-wallet.md](44-wallet.md)).
- When switching to a personal deployment, the active copy leaves after the worker removes its connections and wipes its store. The Mac retries on a failure. Connections must be made again. Existing computers are separate and continue to count until removed.

## Addresses

- Opal ships `https://opal.land` as its network address. `networkUrl` or `EGG_NETWORK_URL` can override it. Platform callbacks use `/c/<id>/channel/…`, `/c/<id>/source/…` and `/c/<id>/connect/…`. Calls use the copy's own OpenAI and Telnyx credentials. Voice notes use the host's Workers AI binding.
- The worker makes routine URLs through `GET /hooks/:id/:watch`. It signs the full helper object name and trigger. A callback for another copy cannot use the signature.
- The shared worker uses `EGG_SHARED_DOMAIN=opal.land` in Cloudflare. Wrangler preserves the host setting with `keep_vars` so personal deployments stay separate (E8). The host routes wildcard HTTPS and catch-all mail to the worker and enables email sending.
- Mail uses `opal-<id>@<domain>`. Private links use `https://<id>.<domain>` so a Mac cannot serve content on the account origin. The apex never opens a private tunnel. Both stay unavailable without host configuration.

## Hosting limits

- The host pays for shared computers and Workers AI voice notes. Account creation is rate limited by address. Unlinked copy keys have no creation limit.
- A Composio project serves one copy because its deliveries use one callback address. Each copy needs its own project.
- A change to the machine recipe rebuilds a computer when it next wakes. The worker and app need a coordinated rollout because older clients omit the session on Apps and chat requests.

## Verification

Worker tests cover account binding, signed routes, callbacks, addresses, approvals and stores. Daemon tests cover sign-in, copy switching, Apps, website sessions, payments, calls and cloud helpers against stand-ins. A deployed worker, provider accounts and a real checkout remain unverified.
