# 14 Research notes

What this file is: outside facts the plan leans on, gathered by web research on 2026-11-24. They were not independently verified. Prices, limits and product status change: re-check a fact at its source before building on it. Items marked "unverified" came from thin or secondary sources.

## Cloud capabilities

**Cloudflare Sandbox.** Sources: https://developers.cloudflare.com/sandbox/concepts/lifetime/ , https://developers.cloudflare.com/containers/guides/snapshots/ , https://developers.cloudflare.com/containers/platform/limits/ , https://developers.cloudflare.com/containers/configuration/outbound-traffic/ , https://developers.cloudflare.com/browser-run/features/live-view/
- Commands, background processes and a browser terminal: available, through the Container API on the object (`ctx.container.exec`).
- Sandbox SDK 1.0 no longer owns the container. The object starts it. The SDK only adds file access, bucket mounts and directory backups, and needs its `sandbox-shim` helper in the image. That helper ships only inside a Docker image, so Opal does not use the SDK.
- With the `durable_object` policy an object can start a Cloudflare-managed image, `cloudflare/debian-trixie`, by name, with nothing built or pushed. That policy does not pull from Docker Hub or other registries. Source: https://developers.cloudflare.com/containers/guides/image-management/ , read 2026-11-24.
- `setInactivityTimeout` belongs to one instance of the object. A restarted instance has none, and a machine whose object goes quiet without one is stopped shortly after. It must be set after `start()` and again in the constructor when the machine is already running. Source: https://developers.cloudflare.com/containers/api/durable-object-container/ , read 2026-11-24.
- `exec` takes a `ReadableStream` as standard input and gives standard output as a stream. A command cannot start in a working folder that does not exist. Source: https://developers.cloudflare.com/containers/guides/execute-commands/ , read 2026-11-24.
- Per-object images, sizes and snapshots need the `durable_object` scheduling policy, which is beta.
- Disk is cleared on stop. Snapshots (beta, 20 GB, 30-day life) and directory backups to R2 restore it.
- Snapshots are taken by a call, not automatically. They hold the root file system only, are tied to the image they came from, and cannot be listed or deleted.
- Machine sizes from 256 MB up to 4 processors with 12 GB and a 20 GB disk.
- Internet access is off unless enabled, with allow lists and credential injection through the worker. HTTPS is intercepted with a certificate made at each start, which the image must trust. At most 128 intercepts a machine.
- The ready-made desktop was removed from the Sandbox SDK. A desktop stream has to be built into the image.
- The hosted browser offers a live, interactive view but no lasting sign-ins.
- Deploying new worker code (read 2026-12-03). An object keeps its old code for up to 300 seconds, or until it hibernates, then resets and takes the new. Sockets accepted with the hibernation API stay connected through that; others drop. A machine managed by its object takes no part in rollouts, and a deploy with no container change starts none. Whether a reset object's running machine is ever stopped is not stated; a restarted object has no inactivity timeout, as above. `wrangler deploy --var NAME:value` puts a string in `env.NAME` and wins over `vars` in the config. Sources: https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/ , https://developers.cloudflare.com/containers/configuration/rollouts/ , https://developers.cloudflare.com/workers/wrangler/commands/workers/
- Not verified: snapshot pricing and restore time, and running a desktop and Chromium inside a Cloudflare container.
- Testing: `@cloudflare/vitest-pool-workers` 0.23 needs vitest 4. Opal is on vitest 5, so the worker's logic is tested as plain modules.
- More sources: https://developers.cloudflare.com/containers/api/durable-object-container/ , https://developers.cloudflare.com/containers/configuration/scheduling-policy/ , https://developers.cloudflare.com/sandbox/reference/ , https://developers.cloudflare.com/sandbox/tutorials/claude-code/

## Cloud computers for hatchlings

| Option | Persistence | Scheduling | Browser | Cost model |
|---|---|---|---|---|
| Cloudflare Durable Objects, Agents SDK, Sandbox SDK | Object storage is durable. Sandbox disk is not, back up the workspace to R2 | Built in, survives eviction | Separate product, Browser Run | $5 a month base. Sandbox billed per active CPU second, nothing while asleep |
| Claude Managed Agents (beta) | Managed sandbox per session, event history kept server side | Built-in cron deployments | Not confirmed (unverified) | Tokens plus $0.08 per session hour |
| OpenAI Agents API (beta) | Hosted sandbox, removed after an hour idle, outputs kept as artifacts | Recurring automations | Hosted browser | Per 20 minutes of active container |
| E2B | Pause and resume | None | Bring your own | Per vCPU second |
| Fly Sprites | 100 GB durable disk, fast checkpoints | None | Install your own | Per CPU hour, cheap cold storage |
| Modal, Daytona, Vercel Sandbox | Snapshots | Varies | Bring your own | Per second |

Sources: https://developers.cloudflare.com/containers/pricing/ , https://developers.cloudflare.com/agents/api-reference/schedule-tasks/ , https://platform.claude.com/docs/en/managed-agents/overview , https://developers.openai.com/api/docs/guides/agents-api/environments/openai-hosted , https://e2b.dev/pricing , https://fly.io/sprites

Browsers: Cloudflare Browser Run includes 10 hours a month then $0.09 per hour. Browserbase is $20 a month for 100 hours.

**Agents that run in a machine.** Read on 2026-11-24 and run on Cloudflare the same day.
- Claude Code: `claude -p --output-format stream-json`. `ANTHROPIC_BASE_URL` points it at the worker.
- OpenAI Codex CLI 0.172.0: `codex exec --json`. A provider of Opal's own in `~/.codex/config.toml` (`base_url`, `env_key`, `supports_websockets = false`) points it at the worker. Usage arrives in the `response.completed` event.
- Neither needs a real key in the machine: the worker adds it on the way out.
- Signing in with a subscription on a machine with no browser. Claude Code: `claude auth login` prints a link and reads the pasted code; it saves under `CLAUDE_CONFIG_DIR`; `ANTHROPIC_API_KEY` in the environment wins over a sign-in; with only `ANTHROPIC_BASE_URL` set, the sign-in is still used and a gateway must pass `Authorization` and `anthropic-beta` on unchanged. Codex: `codex login --device-auth` (the owner must allow device code login in ChatGPT's security settings); it saves `auth.json` under `CODEX_HOME`; `CODEX_API_KEY` wins for `codex exec`; a provider with `requires_openai_auth = true` sends the ChatGPT sign-in to its `base_url`; ChatGPT-paid calls go to `chatgpt.com/backend-api/codex`.
- One subscription on many machines, read on 2026-11-25. Claude: `claude setup-token` "prints the token to the terminal without saving it", a "one-year OAuth token" to set as `CLAUDE_CODE_OAUTH_TOKEN` "wherever you want to authenticate". It only makes model requests, never renews, is not read in `--bare` mode (which the docs say will become the default for `-p`), and cannot be listed or revoked from a page the docs name. The command draws an interface and needs a terminal. Seen in the program itself: the token starts `sk-ant-oat`, and a stand-in is sent as it is, with `oauth-2025-04-20` in `anthropic-beta`.
- Anthropic's terms on this: "designed to support ordinary use of Claude Code"; developers may not "offer Claude.ai login into their own applications" or "collect, store, or intermediate Claude.ai credentials or session tokens"; this does not "prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription, including where a platform hosts Claude Code". Usage limits "assume ordinary, individual usage".
- ChatGPT: "Do not share the same file across concurrent jobs or multiple machines"; "Use one `auth.json` per runner". The sign-in renews about every 8 days and each renewal ends the copies. A Codex access token (`CODEX_ACCESS_TOKEN`, 7 to 90 days, no renewal) exists for Business and Enterprise workspaces only. Checked again on 2026-12-04: unchanged. `codex login` signs in through the browser by default; `--device-auth` is beta and a personal account turns it on in ChatGPT's security settings; `--with-api-key` and `--with-access-token` read from stdin; `codex login status` ends with 0 when signed in and names ChatGPT when that is how.
- Sources: https://code.claude.com/docs/en/legal-and-compliance , https://code.claude.com/docs/en/env-vars , https://code.claude.com/docs/en/github-actions , https://learn.chatgpt.com/docs/auth/ci-cd-auth , https://learn.chatgpt.com/docs/enterprise/access-tokens
- Sources: https://code.claude.com/docs/en/authentication , https://code.claude.com/docs/en/llm-gateway , https://code.claude.com/docs/en/cli-reference , https://learn.chatgpt.com/docs/auth , https://learn.chatgpt.com/docs/enterprise/connect-to-a-gateway
- Sources: https://developers.openai.com/codex/noninteractive , https://developers.openai.com/codex/config-reference

No provider offers a durable inbox for a desktop that is often offline. Opal has to keep one. That is what [09-cloud-halves.md](09-cloud-halves.md) designs.

## Chat channels

Researched on 2026-11-26. How Opal uses this is in [23-channels.md](23-channels.md).

**Telegram.**
- Bot API 10.5 is current (2026-11-22). Webhooks, so nothing has to stay connected. `setWebhook` takes a `secret_token` that Telegram sends back in `X-Telegram-Bot-Api-Secret-Token`.
- A link `t.me/<bot>?start=<code>` reaches the bot as `/start <code>`. Up to 64 characters of letters, digits, `_` and `-`.
- `getMe` returns `BotFullInfo` since 10.5. `id` and `username` are still there.
- `sendMessageDraft` streams a reply as it is written. Open to all bots since 9.5 (2026-03-01). `sendRichMessageDraft` since June 2026.
- Bot chats are not end-to-end encrypted.
- Source: https://core.telegram.org/bots/api-changelog

**The six after Telegram.** Read in each platform's own docs on 2026-11-26.
- Slack: calls are signed `v0=` HMAC-SHA256 of `v0:<timestamp>:<body>` with the signing secret, five minutes of tolerance. The address is checked with a `url_verification` challenge. `message.im` needs `im:history`, replies need `chat:write`. An app manifest in a link pre-fills all of it. No rule against assistants. https://docs.slack.dev/authentication/verifying-requests-from-slack , https://docs.slack.dev/app-manifests/configuring-apps-with-app-manifests
- LINE: `x-line-signature` is base64 HMAC-SHA256 of the body with the channel secret. A reply token is free, works once, for a minute. A push counts: 200 a month on Japan's free plan. A 15-minute token comes from the channel ID and secret. The webhook address can be set by API, the "Use webhook" switch cannot. https://developers.line.biz/en/reference/messaging-api/ , https://developers.line.biz/en/docs/messaging-api/pricing/
- Teams: each activity carries a token from `https://api.botframework.com`, keys at `https://login.botframework.com/v1/.well-known/keys`, audience the app ID, with a `serviceUrl` claim. Replies are `POST {serviceUrl}/v3/conversations/{id}/activities` with a client-credentials token. New bots are single tenant. Work or school accounts only, and the app must be installed for the person. A registration made in the Developer Portal alone is reported to fail on replies. https://learn.microsoft.com/en-us/azure/bot-service/rest-api/bot-framework-rest-connector-authentication
- Google Chat: Google signs each call for the endpoint URL. A new app is a Workspace add-on unless unticked, with a different event shape and caller. Replies use a service account and the `chat.bot` scope. Business or Enterprise Workspace only. No link opens a chat with an app. https://developers.google.com/workspace/chat/verify-requests-from-chat , https://developers.google.com/workspace/add-ons/chat/build
- Twilio: `X-Twilio-Signature` is base64 HMAC-SHA1, with the auth token, of the address followed by every field's name and value sorted by name. An empty TwiML answer sends nothing. The number's webhook can be set by API. A trial sends only templates. A US local number needs A2P 10DLC registration. About $0.008 a segment in the US. https://www.twilio.com/docs/usage/security , https://www.twilio.com/docs/usage/trials
- Cloudflare Email Service: Email Routing in, Email Sending out (beta). The domain must use Cloudflare DNS: there is no address without one. Mail failing SPF and DKIM, or DMARC, is rejected before the worker, and the result is in the first `Authentication-Results: mx.cloudflare.net` header. Sending to any address needs Workers Paid: 3,000 a month included. `Message-ID` cannot be set, `In-Reply-To` and `References` can. https://developers.cloudflare.com/email-service/

**Writing to someone first.** For [30-reaching-others.md](30-reaching-others.md), read on 2026-11-30.
- Slack: `chat.postMessage` with a user's ID as `channel` opens a DM with that user if none is open. `chat:write` is the scope listed. `channel_not_found` if the app may not DM them, `messages_tab_disabled` if the app's Messages tab is off. https://docs.slack.dev/reference/methods/chat.postMessage/
- Cloudflare Email Sending: Workers Paid with a sending domain reaches any recipient. The free plan reaches only destination addresses verified in the account. The daily quota starts low and grows, with no figure given. Still beta. https://developers.cloudflare.com/email-service/platform/limits/
- LINE: a push is delivered only to friends of the account (or users who wrote in the last 7 days, per a summary of the reference). To anyone else it answers 200 and delivers nothing. https://developers.line.biz/en/reference/messaging-api/
- Telegram: the docs read did not state that a bot cannot write first. It is general knowledge, not checked. https://core.telegram.org/bots/faq

**WhatsApp.**
- Since 2026-01-15 Meta bars providers from offering general-purpose AI assistants on the WhatsApp Business Platform. A business serving its own customers is not covered.
- An exception for the EEA, Brazil and Italy is reported, with a charge per message, and an interim order from the European Commission in June 2026. Unsettled.
- Running an unofficial client against a personal number breaks WhatsApp's terms. The number can be banned without warning.
- Only third-party write-ups were read. Meta's own terms and price list were not. Whether a bot that serves only its owner counts as general-purpose is not known.
- Sources: https://monochat.ai/blog/whatsapp-ai-chatbot-policy-2026 , https://socialmate.app/blog/whatsapp-general-purpose-chatbot-ban-self-hosted-alternative/ , https://whatsapp.checkleaked.cc/blog/avoid-whatsapp-ban

**Channel support.** See [24-channel-catalogue.md](24-channel-catalogue.md).
- Discord: commands arrive by webhook, plain messages need its Gateway socket. Source: Chat SDK's adapter docs.

**Chat SDK.**
- Vercel's. One interface over many chat platforms. Official adapters, `@chat-adapter/*`: Slack, Microsoft Teams, Google Chat, Discord, Telegram, WhatsApp Business Cloud, Messenger, Instagram, X, GitHub, GitLab, Linear, Notion, Gmail, Twilio, Twitch and a web one. Source: https://vercel.com/docs/chat-sdk/adapters
- Cloudflare ships `agents/chat-sdk`, which keeps its state in Durable Object SQLite, and a Telegram example.
- Versions were not checked. Check before installing.
- Sources: https://developers.cloudflare.com/agents/runtime/communication/chat-sdk/ , https://github.com/cloudflare/agents/tree/main/examples/chat-sdk-messenger , https://chat-sdk.dev/adapters

## Calls

Read in OpenAI's and Telnyx's docs on 2026-12-03. Nothing here has been run. How Opal uses it is in [40-calls.md](40-calls.md).

**GPT-Live over SIP.**
- A call goes to `sip:<project id>@sip.api.openai.com;transport=tls`, port 5061, SRTP. Also `sip-eu` and `sip-in`. None in Asia. The project needs GPT-Live SIP access.
- OpenAI then posts `live.transport.incoming` to the project's webhook: `data.type` is `sip`, with `data.session_id` and `data.sip_headers` (what the caller's side sent, not checked by OpenAI). Signed as Standard Webhooks: `webhook-id`, `webhook-timestamp`, `webhook-signature` (`v1,` and base64 HMAC-SHA256 of `id.timestamp.body`, keyed with the base64 part of the `whsec_` secret), five minutes of tolerance, sent again for up to 72 hours.
- `POST /v1/live/sessions/{id}/accept` with `{ session: { type: "live", model, instructions, delegation } }` and no `audio.format`. `/reject` takes `{ status_code }`, `/refer` a `target_uri`, `/hangup` nothing.
- The sideband is `wss://api.openai.com/v1/live/sessions/{id}/attach`, with the API key. It replays the last three seconds, so events are taken once by `event_id`. Instructions and model cannot change after the call starts. Only `session.delegation.responses` can, by `session.update`.
- Words are put in the voice's mouth with `session.commentary.append` or `session.instructions.append`, 500 tokens at most. Keys pressed arrive as `transport.dtmf.received`. `session.usage.updated` and `session.closed` carry `usage.seconds`. `session.input_transcript.delta` has no end-of-turn mark.
- A call out is `POST /v1/live/sessions` with `transport: { type: "sip", destination, trunk: { provider_url, auth: { type: "digest", username, password }, caller_number } }`, then `transport.ringing`, `transport.answered` or `transport.failed` on the sideband. Ringing lasts three minutes at most, a call two hours.
- The guides use `gpt-live-1`. `gpt-live-1.1` over SIP is not stated.
- A forum post of 2026-09-28, unconfirmed, reports calls from Telnyx refused with a 400. The key, the webhook and the SIP address must be of one project, or the session is not found.
- Sources: https://developers.openai.com/api/docs/guides/voice-sip , https://developers.openai.com/api/docs/guides/webhooks , https://developers.openai.com/api/docs/guides/live-delegation , https://developers.openai.com/api/reference/resources/live/sideband-websocket

**Telnyx.**
- Its guide for GPT-Live: an FQDN connection to `sip.api.openai.com:5061`, TLS, SRTP, and the number's translated number set to the OpenAI project ID. It sends a header `OpenAI-Alpha: quicksilver=v3` that OpenAI's guide does not name. Opal does not send it.
- API v2, with a bearer key: `GET /phone_numbers?filter[phone_number]=`, `POST /outbound_voice_profiles` (allowed countries, calls at once, a daily spend limit), `POST /fqdn_connections`, `POST /fqdns`, `POST /credential_connections` (user name of 4 to 32 letters and digits, password of 8 to 128), `PATCH /phone_numbers/{id}` (`connection_id`), `PATCH /phone_numbers/{id}/voice` (`translated_number`). The deletes, and the value that takes a number off a connection, were not found in the pages read.
- For calls out its proxy is `sip.telnyx.com`, TLS on 5061, with a digest challenge. `sip.telnyx.asia` is a beta.
- Media Streaming sends a call's audio over a WebSocket: the fallback in file 40. Not read in detail.
- On 2026-12-05 the owner’s Pretrial portal showed Singapore +65 with search disabled and reported no search coverage. Availability after upgrading is unverified. [Telnyx Pretrial ordering limits](https://developers.telnyx.com/docs/account-setup/levels-and-capabilities/pretrial).
- Singapore numbers: local, national and toll-free, no mobile. A person needs a passport or ID, a Singapore address, proof of it under three months old and what the number is for. About 72 hours to approve, about 5 US dollars a month.
- Sources: https://developers.telnyx.com/docs/voice/sip-trunking/gpt-live-configuration-guide , https://developers.telnyx.com/api-reference/fqdn-connections/create-an-fqdn-connection , https://developers.telnyx.com/api-reference/credential-connections/create-a-credential-connection , https://developers.telnyx.com/api-reference/outbound-voice-profiles/create-an-outbound-voice-profile , https://developers.telnyx.com/api-reference/phone-number-configurations/update-a-phone-number-with-voice-settings , https://developers.telnyx.com/docs/voice/sip-trunking/sip-signaling-addresses , https://support.telnyx.com/en/articles/3739573-singapore-did-requirements

## Composio (checked 2026-12-03)

How Opal uses this is in [41-app-events.md](41-app-events.md). Read from the docs pages and from the live OpenAPI file, `https://backend.composio.dev/api/v3.1/openapi.json`. This area changes monthly: re-read before trusting it.

**The API.**
- Base `https://backend.composio.dev/api/v3.1`, header `x-api-key` with a project key. `/api/v3` is frozen and still supported; 3.1 is current.
- Lists answer `{items, next_cursor, ...}`. Errors answer `{"error":{"message","code","slug","status",...}}`; a 429 answers `{"message"}` with no wrapper. Limits are per organisation per minute: 2,000 on the free plan.
- A project's API key is made and copied at `https://dashboard.composio.dev/~/project/settings/api-keys`. Source: https://docs.composio.dev/docs/quickstart
- Sources: https://docs.composio.dev/reference , https://docs.composio.dev/reference/errors , https://docs.composio.dev/reference/rate-limits

**Apps and events.**
- `GET /toolkits` (`search`, `sort_by`, `limit`): each has `slug`, `name`, `meta.logo`, `meta.triggers_count`, `composio_managed_auth_schemes` (not empty when Composio brings the sign-in), `no_auth`, `deprecated`.
- `GET /triggers_types?toolkit_slugs=`: each has `slug`, `name`, `types` (`webhook`, `poll`), `config` (a JSON Schema of its settings) and `payload`.
- Real time: Slack, Asana, Notion, Outlook, Gmail, Google Calendar. Polled, every 2 minutes by default: Google Drive, Google Sheets, OneDrive. Gmail by polling does not look back: the first poll only sets a baseline.
- Source: https://docs.composio.dev/docs/triggers

**Signing a user in.**
- An auth config per app: `GET /auth_configs?toolkit_slug=`, or `POST /auth_configs` with `{"toolkit":{"slug"},"auth_config":{"type":"use_composio_managed_auth"}}`, which answers `auth_config.id` (`ac_...`).
- `POST /connected_accounts/link` with `auth_config_id`, `user_id`, `callback_url` answers `redirect_url`, a hosted sign-in page. Afterwards the browser goes to the callback with `status` and `connected_account_id` added; the docs say these prove nothing by themselves.
- `GET /connected_accounts?user_ids=&toolkit_slugs=&statuses=ACTIVE`: each has `id` (`ca_...`), `status`, `is_disabled`, `toolkit.slug`.
- Sources: https://docs.composio.dev/docs/authentication/programmatic-auth-configs , https://docs.composio.dev/docs/tools-direct/authenticating-tools

**Trigger instances.**
- `POST /trigger_instances/{TRIGGER_SLUG}/upsert` with `user_id`, `connected_account_id`, `trigger_config` (and optionally `type`, `polling_interval` in minutes) answers `trigger_id` (`ti_...`). The same settings again answer the same instance.
- `DELETE /trigger_instances/manage/{id}`. `PATCH` the same address with `{"status":"enable"|"disable"}`. Disabling a connected account disables its triggers, and enabling it again does not bring them back.
- Sources: https://docs.composio.dev/docs/setting-up-triggers/creating-triggers , https://docs.composio.dev/docs/setting-up-triggers/managing-triggers

**Deliveries.**
- One address per project: `POST /webhook_subscriptions` with `webhook_url`, `enabled_events: ["composio.trigger.message"]`, `version: "V3"`. A second one is refused with 409, so an existing one is changed with `PATCH /webhook_subscriptions/{id}`. Every answer carries the `secret`.
- Each delivery is a POST with `webhook-id` (the same on a retry), `webhook-timestamp` (seconds) and `webhook-signature`: `v1,` then base64 of HMAC-SHA256 over `{id}.{timestamp}.{body}`, keyed with the secret as it is. Composio's own SDK accepts any of several signatures in the header and allows 300 seconds either way.
- The body: `{id, type, timestamp, metadata: {trigger_id, trigger_slug, toolkit_slug, connected_account_id, user_id}, data}`. Any 2xx acknowledges; anything else is retried. How often is not documented.
- Sources: https://docs.composio.dev/docs/setting-up-triggers/subscribing-to-events , https://docs.composio.dev/reference/api-reference/webhook-events/composio_trigger_message

**Actions (checked 2026-12-04).** How Opal uses them: [43-app-actions.md](43-app-actions.md).
- `GET /tools?toolkit_slug=&query=&limit=` lists an app's actions. Each has `slug`, `name`, `description`, `human_description`, `toolkit.slug`, `input_parameters` (a JSON Schema), `tags`, `is_deprecated`. `query` is a soft full-text filter. `GET /tools/{slug}` is one.
- Every action carries a hint among its `tags`: `readOnlyHint`, `createHint`, `updateHint` or `destructiveHint`. Composio sets them on a best-effort basis and says to list actions by name for anything that must be gated.
- `POST /tools/execute/{slug}` with `user_id`, `connected_account_id`, `arguments` answers `{data, error, successful, log_id}`. A failed action is a 200 with `successful: false`.
- Sessions (the tool router) and a per-user MCP address exist too, with their own approvals. Opal does not use them: each puts a credential in the caller.
- Sources: the OpenAPI file above, https://docs.composio.dev/docs/sessions/tool-access , https://docs.composio.dev/docs/governance/approvals

**Price.**
- The free plan (Hobby): 100,000 tool calls a month, and 50,000 trigger events a month of which up to 10,000 on apps Composio signs the user in to. It stops at the cap. Trigger events are metered apart from tool calls, per event delivered, not per poll. The paid plan is 29 dollars a month, then 0.003 dollars an event.
- Self-hosting is for enterprise plans only: read on the pricing page earlier the same day, and not looked for again in the second reading.
- Source: https://composio.dev/pricing/platform

## Sync engines

Considered for the cloud to local hand-off and rejected in favour of a plain inbox.

- Electric: acquired in Aug 2026, hosted service winding down.
- InstantDB: reportedly acquired in Aug 2026, hosted service ending (unverified).
- Triplit: team joined Supabase in 2025, reported stalled.
- Zero and PowerSync: mature, but both assume a server database with a known schema.
- LiveStore: closest in concept (an event log materialised into SQLite), still beta.

Three hosted services ended or were absorbed within about a year. A simple log Opal owns carries less risk.

## Voice

**OpenAI GPT-Live.** Opal's voice engine. Read from OpenAI's docs on 2026-11-24. Nothing here has been run against the live API yet.
- Models: `gpt-live-1.1` and `gpt-live-1`. Full duplex: it listens while speaking.
- Built around delegation: the voice converses and a backend does the work. The mode is fixed when the session is created.
  - Responses delegation: `session.delegation = { type: "responses", responses: { model, instructions, tools, tool_choice, parallel_tool_calls, max_output_tokens, service_tier, reasoning, text }, acknowledgement_delay_ms }`. Suggested backend model `gpt-6-luna`. Function tools use the Responses function schema and the app runs them. The voice model itself calls no tools.
  - Backend events arrive as `{ type: "response.event", delegation_id, event }`. Read function calls from the nested `response.output_item.done`. The nested `response.completed` carries no output.
  - Results go back with `response.item.create` (`function_call_output`, same `call_id`, string `output`), then `response.create`. Results alone do not resume the backend. The guide suggests `parallel_tool_calls: false` to begin with.
  - Client delegation: `{ type: "client", acknowledgement_delay_ms }`. The app gets `session.delegation.created` (`delegation.id`, target `client`, no task text) and runs its own agent.
- Browser connection: WebRTC. The browser posts its offer to your server, which calls `POST /v1/live/sessions` with the API key and `{ session, transport: { type: "webrtc", sdp } }`, and gets `201 { session: { id }, transport: { type: "webrtc", sdp } }`. No client token. The `oai-events` data channel must exist before the offer. The app waits for `session.started` and never sends `session.start`.
- Fixed at creation: model, instructions, voice (`audio.output.voice`, default `marin`), delegation mode, `wake_policy`, `idle_timeout_s` (5 to 60), and `input` (up to 128 messages and 8,192 tokens, `{ type: "message", role: developer|user|assistant, content: [{ type: input_text|output_text, text }] }`). `session.update` changes only `session.delegation.responses.*`.
- Transcripts: `session.input_transcript.delta` and `session.output_transcript.delta`, each `{ delta, start_ms, end_ms }`. There is no end-of-turn event.
- Feeding results back: `session.commentary.append` (spoken, paraphrased), `session.thinking.append` (silent), `session.instructions.append` (behaviour or exact wording, can interrupt speech). Each `{ event_id, delegation_id: null | id, content }`, plain text, 500 tokens at most, acknowledged by `*.appended` with `client_event_id`. A thinking or commentary append cancels pending automatic acknowledgements. A thinking append is "not spoken on append", but the docs do not promise the voice stays silent after one, and they give no event or flag that adds context without a possible reply (re-read 2026-11-25).
- Other events: `session.paused` and `session.resumed` (standby), `session.usage.updated` (`usage.seconds`, `context_window.usage_ratio`), `session.input_audio.mute` and `unmute`, `error` (`error.code`, `error.message`, `error.client_event_id`), `session.close` then `session.closed` (`reason`: `close_requested`, `expired`, `content`, `remote_hangup`, `connection_lost`).
- No client event interrupts or cancels speech. Stopping speech does not stop backend work.
- The voice does not accept images.
- Price: $0.05 a minute active, $0.02 a minute standby, billed per second. Backend model and tool usage is billed separately.
- Not stated in the pages read: a maximum session length, and the allowed `reasoning.effort` and `text.verbosity` values for each backend model. The voice spike must confirm these, and the latency targets.
- Sources: https://developers.openai.com/api/docs/guides/live , https://developers.openai.com/api/docs/guides/live-delegation , https://developers.openai.com/api/docs/guides/live-conversations , https://developers.openai.com/api/docs/guides/voice-webrtc?api=live , https://developers.openai.com/api/docs/guides/live-migration

**Open speech models that run in a browser.** Read on 2026-11-26, for [25-local-ears.md](25-local-ears.md).
- Detecting speech: Silero VAD is what most voice agents use. `@ricky0123/vad-web` 0.0.31 ships v5 and v6 (512 samples a frame at 16 kHz) with a worklet, on `onnxruntime-web`. Its defaults are speech 0.3, not speech 0.25, 1,400 ms of quiet to end, 800 ms kept from before. TEN VAD claims to be lighter and more exact, by its makers' own tests, under Apache 2.0 with a non-compete clause.
- Speech to words: Transformers.js 4.3.2 runs Whisper, Moonshine v1, Parakeet CTC and Voxtral Realtime. Moonshine is MIT, built for short live speech, about six tokens a second of sound. Moonshine v2 streaming (February 2026) has ONNX builds from the community only. Kyutai's streaming model has no ONNX build.
- End of turn from the sound of it: Pipecat Smart Turn v3, BSD-2, 8 MB, a Transformers.js build exists.
- Words to speech: Kokoro 82M, Apache 2.0, 24 kHz, a Transformers.js build with a million downloads. Kyutai Pocket TTS, MIT, 100M, about 200 ms to first sound and six times real time on a laptop CPU, no official browser build.
- Measured here on 2026-11-26, Chrome, M-series Mac, WebGPU: Moonshine base takes about 0.1 s for a second of sound once warm. Loading and warming it takes 4 to 16 s. Kokoro at full precision makes 3.5 s of speech in about 1 s once warm, and its first sound takes 5 s. Making speech while transcribing slowed the transcripts from under a second to several, which is why no speech is made while the user speaks.
- Measured here on 2026-11-26, the app's browser pane, M-series Mac, WebGPU, the same 12.8 s of speech cut to three lengths. Cohere Transcribe at four bits: 0.64 s for 2 s of sound, 0.69 s for 4 s, 1.2 s for 12.8 s. Moonshine base in the same pane: 0.42, 0.45 and 1.2 s. On the 2 s cut Moonshine wrote "Insects were the first to find the insects" and on 4 s ended "to the A."; Cohere wrote both as said. Cohere's first fetch is 2.1 GB (167 s here) and it takes 92 to 105 s to start from the browser's own copy, every time. On the Open ASR leaderboard its makers and others report it first for English; Parakeet TDT v3 is about 6.3% word error and Whisper large v3 turbo about 7.8%, from secondary write-ups, not checked against the leaderboard.
- Sources: https://docs.vad.ricky0123.com/user-guide/algorithm/ , https://github.com/ten-framework/ten-vad , https://github.com/moonshine-ai/moonshine , https://huggingface.co/pipecat-ai/smart-turn-v3 , https://github.com/hexgrad/kokoro , https://github.com/kyutai-labs/pocket-tts

**OpenAI Realtime.** The older voice API. Not used by Opal. Kept here for comparison.
- Models: `gpt-realtime-2.1` and a mini variant. The voice model calls function tools itself.
- Audio price per million tokens: $32 in and $64 out. Session cap of 60 minutes.
- OpenAI publishes a migration guide from Realtime to Live.
- Sources: https://developers.openai.com/api/docs/guides/realtime , https://developers.openai.com/api/docs/pricing

**Gemini Live.**
- `gemini-3.8-live`, WebSocket only, with ephemeral tokens.
- Roughly a tenth of the Realtime audio price.
- Short connections (about 10 minutes) with resumption handles.
- Source: https://aistudio.google.com/docs/live-api

## Typed-judgment models

Small, fast, non-generative judge models answer typed questions (yes or no, a choice, a score) with a confidence. Providers the owner has named: TypeSafe Jev, Cloudflare Clef, a local Clef, and OpenAI Decisions. The hosted Clef and Jev APIs were also checked against their provider documentation on 2026-12-04 (sources in file 16). How Opal uses them is in [05-agent-runtime.md](05-agent-runtime.md).

## Creatures written as documents (checked 2026-12-01)

What the creature document, its clamps and its moves rely on ([37-creatures.md](37-creatures.md)). Read by search and from the pages themselves; where only a summary was seen it says so.

**A model writing a 3D figure**
- Parts written as a short list of named primitives come out far better than meshes, and meaning comes out better than geometry: across general models, part-match is about half. So the format is few solids, a closed list of five kinds, and a name on each. Sources: https://arxiv.org/html/2606.11152v2, https://arxiv.org/html/2604.02580v1 (four in ten errors were invented names).
- The common faults are parts that float free, parts wholly inside others, and a wrong front or left. Placement relative to a parent beats absolute coordinates for the first of these (rooted chairs 94.5% against 73 to 90%). Opal keeps absolute coordinates in one small box, because limbs must turn about pivots written in the same frame, and answers the fault another way: a pair is written once and mirrored, eyes are set on the front surface by a ray, and a measured check says which solid touches nothing or will not show. Sources: https://ar5iv.labs.arxiv.org/html/2009.08026, https://arxiv.org/html/2402.09052v1, https://arxiv.org/html/2312.09067v2.
- A check must be deterministic and must say numbers: a picture judge passed a model with gaps between its parts. Validity feedback fixes what will not run and hardly moves the shape, so what is said back is measured geometry, not only what was out of range. Sources: https://arxiv.org/html/2603.26512v1, https://arxiv.org/html/2606.01057v1.
- Rewrites stop paying after the second: plan one or two rounds of "what was wrong", not a loop. Sources: https://arxiv.org/html/2410.05340v2, https://arxiv.org/html/2406.00144v1.
- No study was found of a model writing lists of distance-field solids, nor of clamps for zero-length limbs, bad radii or dull colours: those clamps are Opal's own.

**Solids**
- Exact distances for the rounded box, the flat-ended cone, the ring and the tapered limb, and the melt between solids (it swells the join by up to the melt, and is not the same in another order, so solids melt in the order written). A tapered limb has no surface when its ends differ by more than its length; a melt wider than a solid swallows it. Source: https://iquilezles.org/articles/distfunctions/, https://iquilezles.org/articles/smin/.
- The sculpting grid loses anything thinner than about a cell, which is where the least radius comes from. Source: https://0fps.net/2012/07/12/smooth-voxel-terrain-part-2/.

**What reads as a small friendly figure** (for the skill that says how to write one)
- Two to three heads tall, the head a half or a third of the height, eyes low on the head and near each other, a small mouth, no neck. Round face and big eyes are rated cuter. One or two features carry the whole figure, and it should be known by its outline alone. Sources: https://tips.clip-studio.com/en-us/articles/4863, https://pmc.ncbi.nlm.nih.gov/articles/PMC3260535 (summary only).

**The same moves on any body**
- A move asks for what a part is for (a hand, a foot), not for a bone; a body without the part takes a written variant; a hand's place is said outright (up is up, whatever the arm's rest); parts no move drives get a damped lag that never feeds back. Opal's moves follow all four. Source: Hecker et al., SIGGRAPH 2008, https://doi.org/10.1145/1360612.1360626.
- Follow-through from a spring or a damper that is the same at any frame rate; a new move starts from the pose it found, which is why any move can be cut into at any moment; a quarter of a second is the usual cross-fade. Sources: https://theorangeduck.com/page/spring-roll-call, https://issuetracker.unity3d.com/issues/anim-wrong-default-transition-duration-with-empty-states-or-blendshape-clips.
- Timing: a blink about every 3.5 s; a breath every 3 to 5 s; a jump gathers for a few frames, is in the air a third to two thirds of a second, and sinks into its landing over about an eighth; stretch on one axis is paid for on the other two. Sources: https://en.wikipedia.org/wiki/Blinking, https://mocaponline.com/blogs/mocap-news/platformer-animation-guide.
- No source gives the fallbacks themselves (a wave with no arm, a walk with no feet): those are Opal's.

## Figure outlines (checked 2026-12-01)

**Drawing it with three.js r187, WebGPURenderer on WebGL 2**
- A second copy of each part, turned inside out (`BackSide`) and grown along its normals in clip space through `material.vertexNode`, holds a line of constant pixel width on a rig of separate meshes, mirrored parts included, with MSAA. Checked here in headless Chrome. The shadow pass ignores `vertexNode`, so the copy must not cast.
- Hard-edged shapes tear the copy open unless their normals are joined at each corner; a second attribute holds them.
- A line round the whole figure only, with none where its own parts overlap, needs a stencil id per figure, and the renderer has no stencil buffer unless its host asks (`stencil: true`, or `stencilBuffer` on a pass). A look cannot ask.
- three's own `toonOutlinePass` is the same copy but needs the host's pipeline, takes one colour for everything and does not hold its width. Edge detection (`sobel`, `outline()`, id or normal edges by MRT) and jump flooding all need a pass of the host's; r187 has no jump-flood example.
- The cost is draw calls, not pixels: a published 4,000 meshes take 10.3 ms on this backend against 4.5 ms on `WebGLRenderer`, and `BundleGroup` gives nothing on WebGL. Measured here: [38-figure-look.md](38-figure-look.md).
- Sources: the installed three (`src/nodes/display/ToonOutlinePassNode.js`, `src/materials/nodes/NodeMaterial.js`, `src/renderers/common/Renderer.js`), https://threejs.org/docs/pages/ToonOutlinePassNode.html , https://github.com/mrdoob/three.js/issues/31757 , https://github.com/mrdoob/three.js/issues/30560 , https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904

## Creatures as files, and 3D files to go by (checked 2026-12-02)

For [37-creatures.md](37-creatures.md), read from three.js r187's own source and release notes.
- `GLTFExporter.parseAsync(scene, { binary, animations })` writes position, rotation and scale tracks found by each node's name, on groups as well as meshes, and vertex colours as they are. It has no way to say hidden (no visibility track, here or in the loader), so hiding is a stepped scale to nothing. It reads only classic standard and basic materials: node materials come out with default numbers, so a creature is built with plain ones for its file. No renderer is needed without packed textures. Sources: https://threejs.org/docs/pages/GLTFExporter.html, https://github.com/mrdoob/three.js/releases/tag/r187.
- `GLTFLoader` gives classic materials, which the WebGPU renderer draws as they are. Meshopt needs only three's own decoder module; Draco and KTX2 need decoder files served beside the page, and only files using them fail. A `.vrm` reads as plain glTF, and the older kind faces the other way. OBJ, STL, PLY and FBX loaders are all current; PLY may keep wide numbers that must be narrowed to draw; FBX turns itself upright. Source: https://github.com/mrdoob/three.js/wiki/Migration-Guide.
