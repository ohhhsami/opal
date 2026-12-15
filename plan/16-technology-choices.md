# 16 Technology choices

What this file decides: which technology Opal uses for each job, at which version, and how settled each one is. Serves E15 in [00-brief.md](00-brief.md): the newest good option, not an older default.

Every row was checked against live sources on 2026-11-24. The research was done by web search and was not independently verified. **Before building on a row, re-check its source.** Things in this area change monthly.

Status words:
- **Stable**: released and recommended by its makers.
- **New**: stable but released within the last few months. Expect rough edges.
- **Preview**: a release candidate, beta, or labelled experimental. Each has a fallback.

## Voice and models

| Job | Choice | Status | Fallback |
|---|---|---|---|
| Voice | OpenAI GPT-Live, `gpt-live-1.1` | New | None planned. The engine contract in file 07 allows another |
| Hearing speech start and stop, locally | Silero VAD v6 through `@ricky0123/vad-web` 0.0.31, on `onnxruntime-web` 1.31.1 | Stable | Silero v5, in the same package. TEN VAD is newer but its licence has a non-compete clause |
| Speech to words, locally | Cohere Transcribe 03-2026 (`onnx-community/cohere-transcribe-03-2026-ONNX`, Apache 2.0, 14 languages) through Transformers.js 4.3.2 on WebGPU at four bits. Moonshine base (`onnx-community/moonshine-base-ONNX`, MIT, English) hears while it starts | New, released March 2026 | Moonshine base alone, which is also what runs without WebGPU. Parakeet TDT v3 and Moonshine v2 have no Transformers.js build yet: revisit when they do |
| Words to speech, locally | Kokoro 82M v1.0 (`onnx-community/Kokoro-82M-v1.0-ONNX`, Apache 2.0) through `kokoro-js` 1.2.1, which brings its own Transformers.js 3 | Stable. The package is from May 2025 and is still the maintained browser build | Kyutai Pocket TTS, faster to first sound, once it has an official browser build |
| Voice tone | Web Audio and one AudioWorklet of Opal's own (delay-line pitch, bit and rate reduction, ring, glitches), no library ([39-voice-tone.md](39-voice-tone.md)) | Stable. Built into Chrome | SoundTouchJS's AudioWorklet for pitch, if a tone needs formants kept |
| Phone calls | A Telnyx number and SIP trunk (API v2), straight into GPT-Live's SIP endpoint, `gpt-live-1`, helper `gpt-6-luna` ([40-calls.md](40-calls.md)). Checked 2026-12-03 | New. Not run | Telnyx Media Streaming relayed by the worker to a GPT-Live session. Not built |
| Voice notes in a chat | Workers AI through the worker's `AI` binding: `@cf/openai/whisper-large-v3-turbo` hears (any language), `@cf/deepgram/aura-2-en` and `aura-2-es` speak, as MP3 ([23-channels.md](23-channels.md)). Checked 2026-12-04 | New. Not run | OpenAI `gpt-transcribe` to hear, with the key in Settings. OpenAI's speech endpoint is not a fallback: every model on it shuts down on 2027-01-06. A voice for more languages when Workers AI has one: `melotts` was retired on 2026-11-20 |
| Drawer (fast tool calls behind the voice) | `gpt-6-luna` through GPT-Live's Responses delegation | Stable | `gpt-6.1-terra` if luna is not capable enough. Measure in the spike |
| Thinker (the assistant's agent) | Claude. Opal and helpers by the work on `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`, and `claude-fable-5-2` when the owner says yes. Codex: `gpt-6-luna`, `gpt-6.1-terra`, `gpt-6.2-sol`, `gpt-6.2-astra` ([05-agent-runtime.md](05-agent-runtime.md)) | Stable | Any agent reachable over ACP |
| Model and effort router | Luna Instant (`gpt-6-luna`, reasoning `none`) through Codex app-server on the ChatGPT subscription. Fresh ephemeral thread per classification; warm process, no tools. Checked 2026-12-15: [Luna](https://developers.openai.com/api/docs/models/gpt-6-luna), [app-server](https://learn.chatgpt.com/docs/app-server). See [59](59-model-routing.md) | Built; scripted verification | Configured judge, then word rules |
| Judges | OpenAI Decisions API (`POST /v1/decisions`). Yes or no, choice and score answers with probabilities, about $0.10 per million input tokens | Stable | Cloudflare Clef on Workers AI and TypeSafe Jev (System One). Local Clef planned |
| Cloud assistant models | Chosen per assistant. Called through the cloud worker | Stable | |

## Agents

| Job | Choice | Status | Fallback |
|---|---|---|---|
| Driving Claude | Claude Agent SDK for TypeScript. Pin the version: it releases almost daily and has had breaking changes | Stable, fast-moving | The raw CLI JSON stream |
| Driving other agents | Agent Client Protocol (ACP) version 1, through `@agentclientprotocol/sdk` 2.9.1 (its default import is version 1). Gemini CLI and opencode speak it natively, Codex and Claude through adapters | Stable | Each CLI's own interface |
| Codex CLI adapter | [`@agentclientprotocol/codex-acp`](https://www.npmjs.com/package/@agentclientprotocol/codex-acp) 2.12.1, a dependency of the daemon started by its own Node, so a turn does not wait on `npx`; it includes Codex CLI, raised to 0.174.0 by an override in `pnpm-workspace.yaml` (2026-12-08; the adapter asks for 0.172), and uses a sign-in of Opal's own, in its own `CODEX_HOME`, which that same Codex makes from Settings (`codex login`, file 28) | Stable, fast-moving; checked 2026-11-30 | Set `CODEX_PATH` when the owner wants a different Codex binary |
| Tools offered to agents | Model Context Protocol, 2026-07-28 revision. In-process for Claude through the SDK. For ACP agents a loopback HTTP server on `@modelcontextprotocol/sdk` 1.32.2, which negotiates 2025-11-25 | New | |
| Long tool operations | MCP Tasks extension | New | Plain polling tools |
| A cloud assistant's browser tools | Playwright MCP 0.0.86, attached to the machine's Chromium over CDP | Stable, fast-moving | |
| A helper's screen in a page | noVNC 1.7.0 (`@novnc/novnc`), in Opal and bundled into the worker's private link page ([52-private-links.md](52-private-links.md)). Checked 2026-12-06 | Stable | |
| Recording and playing back a taught routine | Playwright 1.65.1 (`playwright-core`, no browser download), attached the same way. Checked on npm on 2026-11-25 | Stable | The agent does every step with the browser tools |
| Using a computer's apps | cua-driver 0.73.7 ([trycua/cua](https://github.com/trycua/cua), MIT), an MCP server: `mcp --direct` on macOS, `mcp` on Linux with X and the accessibility bus. From GitHub releases `cua-driver-rs-v*`, checked by sha256 (2026-12-09). See [55-computer-use.md](55-computer-use.md) | New, fast-moving | The browser tools, for pages only |
| Keeping agent programs current | Opal's own: npm's registry (sha512) and GitHub releases (sha256). See [54-kept-programs.md](54-kept-programs.md) | Built | The copies that ship with Opal |
| Standing instructions | Agent Skills (a folder with `SKILL.md`, loaded when relevant) | Stable | The run brief |
| Isolating a local run | Anthropic's sandbox-runtime around every agent process: file writes limited to the worktree, network limited to an allow list | Preview | The gate still rejects stray changes. A virtual machine per run is a later, stronger tier |

Things to know:
- ACP version 2 is in preview and changes the protocol. Build against version 1 and watch.
- `@modelcontextprotocol/sdk` 1.x is the maintenance line and will not get the 2026-07-28 revision. That revision is in the v2 packages, `@modelcontextprotocol/server` and `@modelcontextprotocol/client` (2.4.0 on 2026-11-24). Move the tool server to them.
- The sandbox does not cover ACP agents yet.
- Codex's local ACP connection is selectable in Settings. It runs in the adapter's full-access mode, with the owner's CLI permissions, as file 05 says. A real signed-in run passed on 2026-11-30: an Opal tool, a page written with `apply_patch` and shown as a draft, and a shell command that reached the web.
- Google is replacing Gemini CLI with a newer CLI for consumer accounts. Check which one supports ACP before adding it.

## Generated interface

| Job | Choice | Status | Fallback |
|---|---|---|---|
| Format for agent-declared UI | A2UI 1.0 (Google, Apache 2.0) with Opal's own closed catalogue. Opal renders it itself: `@a2ui/react` 0.16 is built on zod 3 and Opal's catalogue is zod 4. `@a2ui/web_core` loads Opal's generated catalogue and validates a page in the tests | New, released 11 Nov 2026 | Opal's own JSON block tree, as originally drafted |
| Schemas and validation | zod 4. It exports JSON Schema natively, which structured model output needs | Stable | |
| Rich text inside a block | Tiptap 3 core (MIT) | Stable | |
| Tables and grids | TanStack Table 9 with TanStack Virtual | New | |
| Board drag and drop | dnd-kit's new React package | Preview | The browser's native drag and drop |
| Calendar | FullCalendar 7, standard edition (MIT) | New | |
| Timeline | Built in Opal on TanStack Virtual. No good free library was found | | |
| Charts | Recharts 3, Opal colour tokens and shared [WebGL2](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices) optical textures (checked 2026-12-06; SVG/CSS paints when unavailable) | Stable | TanStack Charts |
| Diagrams | Mermaid 12, with layout and look pinned | New | |
| Formulas | Opal's own small expression evaluator | | |
| Making files | `docx` 9.16.2, `exceljs` 4.4.0, SheetJS `xlsx` 0.20.3 (from cdn.sheetjs.com: the npm copy stopped at 0.18.5), `pptxgenjs` 4.0.1, `pdfkit` 0.21.0, on the agents' `NODE_PATH`. Checked on npm on 2026-11-30 | Stable | Python libraries when the computer has them |
| HTML to PDF, picture and video | Chrome through `playwright-core` 1.65.1 with `page.clock`, encoded by ffmpeg (the computer's, else `ffmpeg-static` 5.3.0) | Stable | Chromium from Playwright when Chrome is missing |
| Previewing files | `pdfjs-dist` 6.5.438, `docx-preview` 0.4.1, SheetJS 0.20.3, `@aiden0z/pptx-renderer` 1.4.0 (Apache-2.0, checked against PowerPoint output; `pptx-preview` dropped pptxgenjs chart slides), `@lottiefiles/dotlottie-web` 0.83.2. Checked 2026-11-30. The daemon uses the same `pdfjs-dist` (its legacy build, which runs in Node) and SheetJS to read the text of kept files for search; Word and slides are unzipped and read as XML with no library | New | Download |

Licence notes that shaped these choices:
- BlockNote's column layout and exporters, schedule-x's drag and drop, and FullCalendar's timeline are paid or copyleft. Opal's layout blocks are its own, so it needs only a text editor inside a block.
- HyperFormula is GPL only. Opal does not use it.
- Mermaid 12 bundles a layout engine under EPL or GPL. Check this before distributing a desktop build.

## Spatial shell and hands

| Job | Choice | Status | Fallback |
|---|---|---|---|
| Real UI inside the 3D scene | HTML-in-Canvas, Chrome 157 and later. The shell draws each panel into its own texture: three.js r187's `HTMLTexture` still calls the trial names and is not used. Proven in Chrome 158 | New | CSS 3D layering, then flat. See file 15 |
| Renderer | three.js `WebGPURenderer`, release 187, with its built-in WebGL2 fallback | Preview | The same renderer on WebGL2 |
| Shaders in the room | three.js node shading language (TSL). No GLSL in the scene | Stable | |
| Scene in React | React Three Fiber 9. Move to 10, which is built for WebGPU, when it leaves alpha | Stable | |
| Shadows, glass, particles | three.js's own TSL techniques: contact shadows, soft shadow maps, backdrop blur, compute particles | Preview | Instanced particles on WebGL2 |
| Light field and glows | Paper Shaders (`@paper-design/shaders-react` 0.0.82, Apache-2.0): mesh gradient behind the room, and the visuals of a Slide's art ([29-delivered-records.md](29-delivered-records.md)) | Pre-1.0, pin the version | A CSS gradient |
| Pictures on ChatGPT | [Codex app server](https://developers.openai.com/codex/app-server/) with `account/read`, `modelProvider/capabilities/read` and `experimentalFeature/list`. An ephemeral thread uses [image generation](https://github.com/openai/codex/blob/main/codex-rs/ext/image-generation/src/tool.rs). Checked the generated protocol and local response handling on Codex 0.174.0 and 0.177.4 on 2026-12-15 | Local test with simulated account and image | OpenAI Image API when a key is saved |
| Pictures on the API | OpenAI Image API, `POST /v1/images/generations`, and `/v1/images/edits` with `images: [{image_url: data URL}]` (up to 16) to follow earlier pictures; `gpt-image-2.6-flare` then `gpt-image-2.5-flare`; WebP for photos, illustrations and scenes, `output_format: "svg"` for vector and logo, falling back to PNG with `background: "transparent"` since SVG needs project access; `complexity: "medium"`. `gpt-image-1` was shut down on 2026-10-23. Checked 2026-11-30 | New | A picture found in a library, or a visual and an icon |
| Pictures an assistant finds | Wikimedia Commons API (`generator=search` in the File namespace, `prop=imageinfo`, `iiurlwidth=1600`, with a `User-Agent`) and Openverse (`GET https://api.openverse.org/v1/images/?q=`, anonymous). No key for either. Both checked live on 2026-11-30 | New | A page's own share picture or logo, by its address |
| Assistant cursor | Opal's own WebGL2 fragment shader (metaballs) on a small canvas over the window, so it works on all three shell paths. No library | Stable | No cursor: the activity line still says what is happening |
| Typefaces | Geist and Geist Mono (variable), Instrument Serif, bundled through Fontsource, no network fetch | Stable | System fonts |
| Transitions inside a panel | View Transitions through React 19.3 | Stable | |
| Main 3D icons | Prepared 3D files, starting from a public-domain set | Stable | |
| Icons | Fluent UI System Icons (`@fluentui/svg-icons` 1.1.347, MIT, checked on 2026-11-24). Path data for Opal's fixed list of names is copied into the source at build time, regular and filled, on the 20 px grid. In the room the filled form is extruded at runtime. Opal's own workspace mark is the one drawing not from the set: Fluent has only a fried workspace | Stable | |
| Weather in the greeting | Open-Meteo forecast API, `current=temperature_2m,weather_code,wind_speed_10m,is_day` (free, no key, open to the browser; checked on 2026-11-27). The place comes from the browser's location, rounded to two decimals before it is sent, and the reading is kept for twenty minutes, in Celsius; Fahrenheit is converted on the page | Stable | Without a place, the greeting shows no weather |
| Hand tracking | MediaPipe Tasks Vision 1.2 | Stable | |

Not adopted, and why:
- AI-generated 3D icons on demand: 20 to 70 cents each and inconsistent with each other.
- Gaze tracking from a webcam: still research grade. Good enough for "which panel", not for pointing.
- Newer hand models: none with published accuracy better than MediaPipe.

## App and data

| Job | Choice | Status | Fallback |
|---|---|---|---|
| Daemon runtime | Node 26 LTS, running TypeScript directly. Personal recurrence uses native Temporal for local dates, IANA zones and daylight-saving transitions | Stable | Bun, once its Rust rewrite has settled |
| Database | SQLite 3.53 or later, through Node's built-in `node:sqlite` behind a thin wrapper | Preview (release candidate) | `better-sqlite3` behind the same wrapper |
| Keyword search | SQLite FTS5 | Stable | |
| Meaning search | sqlite-vec for vectors, with a small local embedding model (EmbeddingGemma, about 300M parameters) run in the daemon. Not built yet: search is keyword only, and `mergeByRank` and the `Embedder` contract are in place for it | Preview | Keyword search alone |
| Live data in the app | TanStack DB 1.0 over the daemon's event stream: live queries with optimistic updates | Preview (release candidate) | Re-query on each event |
| App framework | React 19.3 with the React Compiler | Stable | |
| Build tool | Vite 8 | Stable | |
| Desktop wrapper | Electron 46.0.0-alpha.16 (Chromium 160), packed by @electron/packager 20.3.1 and signed ad hoc. Standalone, and Opal.command in a folder, fetch what the Mac lacks, each the newest when fetched and checked daily after: Node from nodejs.org, pnpm 10 from npm, GitHub Desktop's dugite-native git and Google's Chrome dmg ([53-mac-app.md](53-mac-app.md)). Move to 46 stable when it ships (mid-December 2026): 45 carries Chromium 156 | Preview | A browser on localhost, which is how Opal starts: the default one if Chrome-based, else Chrome. Below Chromium 157 the room falls back to CSS 3D or flat |
| Version control | The git command line with worktrees | Stable | |
| Cloud | Cloudflare Workers, Durable Objects, Agents SDK 0.34, Containers on the Durable Object scheduling policy, started from Cloudflare's managed image `cloudflare/debian-trixie` so no Docker is needed. No Sandbox SDK. In the machine: Claude Code 2.1.331 for Anthropic keys and OpenAI's Codex CLI 0.172.0 (`codex exec --json`) for OpenAI keys, both checked on 2026-11-24. The owner's terminal in the app is xterm.js 6.0.0 with its fit and web-links add-ons, over the Container API's own pseudo-terminal. On the owner's own computer, the token terminal in Settings uses node-pty 1.1.0 (checked 2026-11-25): the system's `script` cannot be fed keys from a program on macOS. See file 09 | Stable, except that scheduling policy and snapshots, which are beta | Workspace backup to R2 and reinstalling on wake |
| Chat channels | Each by its official webhook, through Opal's own adapter: plain HTTPS calls and the runtime's own crypto, no SDK. Telegram Bot API 10.5. Slack Events API over HTTP. Microsoft's bot connector protocol (the Bot Framework SDK is archived; the protocol is still documented). Google Chat app with an HTTP endpoint and a service account. LINE Messaging API. Twilio for SMS. Email by Cloudflare Email Service: the worker's `email` handler in, the `send_email` binding out, `postal-mime` 4.2.1 to read a mail. All checked 2026-11-26. Design in [23-channels.md](23-channels.md) | Built 2026-11-26. None run against its platform yet. Cloudflare Email Sending is in beta | The Agents SDK's own Telegram channel, once it is no longer experimental. Chat SDK, if its adapters come to take a token at run time |
| Events in apps | Composio, as a source of triggers only: its REST API 3.1 over plain HTTPS (`backend.composio.dev/api/v3.1`, header `x-api-key`) and the runtime's own crypto for its delivery signatures, through Opal's own source contract. No SDK. The owner's key is typed in Settings and sealed in the Hub. Checked 2026-12-03 against its docs and its OpenAPI file. Design in [41-app-events.md](41-app-events.md) | Built 2026-12-03. Not run against Composio yet. Its API moves monthly: `/api/v3` is frozen, 3.1 is current | Nango or Pipedream Connect behind the same contract. A webhook trigger wired by hand |
| Apps without Composio ([58-connections.md](58-connections.md)) | Remote MCP servers over Streamable HTTP, revision 2026-07-28 first and `initialize` with 2025-11-25 for older servers. OAuth 2.1 with PKCE, RFC 9728 and 8414 discovery, the `resource` parameter, Opal's client metadata document, dynamic registration where a server has no other way. Plain HTTPS and the runtime's own crypto, no SDK | Stable | Checked 2026-12-09 |
| Accounts | Passkeys (WebAuthn, discoverable, user verification required) through `@simplewebauthn/server` 14.1.0 in the worker and `@simplewebauthn/browser` 14.0.0 on the page. Proven on workerd on 2026-11-30. See [34-publishing.md](34-publishing.md) | Stable | A code by mail, once the owner's domain sends mail |
| Being in a thing together | Yjs 13.6.33 with `y-protocols` 1.0.7 awareness, relayed and kept by a Durable Object on hibernating WebSockets (Opal's own small relay: `y-partyserver` 2.2.0 holds the document in memory, which a hibernating object would reload on every message). The shared document is Tiptap 3.35 with its collaboration and caret extensions. Checked on npm on 2026-11-30 | Stable | |
| The public list | SQLite FTS5 in Durable Objects, 16 shards merged by bm25. D1 (10 GB a database, read replicas) is the next step up; Cloudflare AI Search and Vectorize add meaning search later. Limits read on 2026-11-30 | Stable | |
| The world ([35-world.md](35-world.md)) | three.js 0.187.0's `WebGPURenderer` held to its WebGL 2 backend (the owner asked for WebGL), node materials in TSL, the room's creatures and materials from `packages/shell`; Geist from Fontsource as one file; one Durable Object per live room with hibernating WebSockets, a separate seat directory, and the shared map in the first room's object. Cloudflare [architecture guidance](https://developers.cloudflare.com/durable-objects/best-practices/architecture-guidance/) checked on 2026-12-13. Sound and picture go between people by WebRTC with `stun.cloudflare.com:3478` | Stable | Cloudflare Realtime (an SFU) when a share must reach more than 20, or people behind strict networks need a relay |
| The phone app's reach ([57-phone-app.md](57-phone-app.md)) | WebCrypto alone on every side (Node 26, Workers, the phone): Ed25519 host key, P-256 device keys and ES256 tickets, X25519, HKDF-SHA256, AES-256-GCM. One hibernating Durable Object per Mac as signal and relay. Cloudflare Realtime TURN by `generate-ice-servers` (checked 2026-12-09; the page was updated 2026-12-01) | Stable. TURN new | The room relay, which needs nothing more. `node-datachannel` for WebRTC on the Mac: not built, check it first |
| The network's browser scripts | Bundled by esbuild 0.28.2 from `apps/cloud/frame` into Workers static assets, by wrangler's build command | Stable | |
| The code for a published address | [`qr`](https://www.npmjs.com/package/qr) 0.7.2 (Paul Miller, no dependencies, about 5 KB) for the modules only; Opal draws them itself as SVG. Its reader, `qr/decode.js`, is used in the tests. Checked on npm on 2026-12-03 | Stable | `lean-qr` 2.7.4 |

Not adopted, and why:
- The Agents SDK's experimental Telegram channel and Chat SDK: both want the bot's token fixed when the worker starts and bring a chat-agent message model. Opal's token is typed in Settings and sealed in the Hub, and its assistant object drives a machine.
- Composio's SDK (`@composio/core`): the eight calls Opal makes are plain HTTPS, and the SDK wants its key when the worker starts, where Opal's is typed in Settings and sealed in the Hub.
- An unofficial WhatsApp client (Baileys): against WhatsApp's terms, the number can be banned, and it needs a socket held open.
- Bun as the daemon runtime: its engine was rewritten three months ago and its process handling does not yet fully match Node's.
- Tauri and other system-webview wrappers: HTML-in-Canvas exists only in Chromium, and WebGPU, camera and microphone are not reliably available in the macOS system webview.
- Jujutsu in place of git: still before 1.0, with fixes for concurrent use landing this month. Revisit at 1.0.
- A different database (Turso's rewrite, PGlite, DuckDB): none is both stable and a better fit than SQLite for one local writer.

## Sign-in for the thinker

Running Claude on the owner's own subscription login works through the Agent SDK. Anthropic's terms do not allow a third-party product to offer that login to its users without approval. For the owner's own use this is fine. Before Opal is distributed to others, it needs either Anthropic's approval or a path where each user supplies an API key.

## Sources

- Image API (models, sizes, SVG output, edits with reference images, `background`, `complexity`, response `data[0].b64_json`), read 2026-11-30: https://developers.openai.com/api/docs/guides/image-generation , https://developers.openai.com/api/reference/resources/images/methods/generate/ , https://developers.openai.com/api/reference/resources/images/methods/edit/
- Wikimedia Commons API and its User-Agent policy, read 2026-11-30: https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy ; Openverse images search, read 2026-11-30: https://api.openverse.org/v1/
- Hosted decision providers, checked 2026-12-04. [Clef REST API](https://developers.cloudflare.com/workers-ai/models/clef/) and [Jev System One API](https://docs.typesafe.ai/introduction/quickstart).
- GPT-Live, Decisions API, model prices: https://developers.openai.com/api/docs/guides/live , https://developers.openai.com/api/docs/guides/decisions.md , https://developers.openai.com/api/docs/pricing
- Local ears, checked 2026-11-26: https://huggingface.co/onnx-community/cohere-transcribe-03-2026-ONNX , https://docs.vad.ricky0123.com/user-guide/api/ , https://github.com/moonshine-ai/moonshine , https://huggingface.co/onnx-community/moonshine-base-ONNX , https://huggingface.co/docs/transformers.js/index
- Claude Agent SDK and sign-in terms: https://code.claude.com/docs/en/agent-sdk/overview.md , https://code.claude.com/docs/en/agent-sdk/typescript.md
- ACP: https://agentclientprotocol.com/updates.md
- MCP revision: https://modelcontextprotocol.io/specification/2026-07-28/changelog.md
- Agent Skills: https://agentskills.io/home
- sandbox-runtime: https://github.com/anthropics/sandbox-runtime
- A2UI: https://a2ui.org/specification/v1.0-a2ui/ , https://developers.googleblog.com/en/a2ui-1-0-generative-ui
- HTML-in-Canvas: https://developer.chrome.com/blog/html-in-canvas , https://developer.chrome.com/docs/web-platform/html-in-canvas/concepts
- three.js: https://github.com/mrdoob/three.js/releases , https://threejs.org/manual/pages/webgpurenderer.html
- MediaPipe: https://github.com/google-ai-edge/mediapipe/releases
- Node, SQLite, TanStack DB, React, Vite: https://nodejs.org/en/about/previous-releases , https://sqlite.org/releaselog/3_54_0.html , https://tanstack.com/blog/tanstack-db-1.0-rc1-going-all-in-on-oracles , https://react.dev/blog/2026/09/09/react-19-3 , https://vite.dev/blog/announcing-vite8
- Electron: https://releases.electronjs.org/
- Voice notes, read 2026-12-04: https://developers.cloudflare.com/workers-ai/models/ (whisper-large-v3-turbo, aura-2-en, aura-2-es), https://developers.cloudflare.com/workers-ai/configuration/bindings/ , https://core.telegram.org/bots/api (Voice, getFile, sendVoice), https://developers.line.biz/en/reference/messaging-api/ (audio message, get content), https://developers.openai.com/api/docs/guides/text-to-speech (the shutdown)
- Events in apps: the sources under "Composio" in file 14
- Chat channels: https://developers.cloudflare.com/agents/runtime/communication/chat-sdk/ , https://chat-sdk.dev/adapters , https://core.telegram.org/bots/api-changelog , and the sources under "The six after Telegram" in file 14
