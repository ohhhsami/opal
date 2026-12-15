# Model and effort routing

Luna Instant decides which model and effort a task needs. It does not answer the owner or replace the working assistant (the owner, 2026-12-15; E2, E10, E16).

## Subscription path

When work is paid by subscription, Opal asks Codex app-server on its own ChatGPT sign-in. No sign-in token is read by Opal, and API keys are removed from the server environment. The server must report a ChatGPT account before any inference. An API-key account is not used.

The router always asks for `gpt-6-luna` with reasoning effort `none` (Instant). One server is kept warm; each classification is a fresh ephemeral thread so requests cannot inherit each other's conversation. It receives only the turn, the assistant's last reply and the classification choices. It cannot answer the owner. Shell, web search and configured MCP servers are disabled. It produces schema-checked JSON with a choice and self-reported confidence; this is not the Decisions API's probability.

Only model/effort classification uses this path. Other judges still use the selected Decision API provider. The usage ledger records router tokens against the subscription.

## Choice and fallback

The existing choices map talk and clear instructions to low, some thinking to medium, real thinking to high, and a complex whole application to max. That tier picks both the model and effort using [05](05-agent-runtime.md). Explicit model settings take precedence. Opal and helpers follow the task when no fixed model is chosen. A model change carries a summary into a fresh session, including when moving down. Max still asks the owner.

A classification has 3.5 seconds including startup. A failed, unavailable, malformed or slow reply falls back to the configured judge, then the caller's word rules. Selecting the model waits at most four seconds for the combined classification; setup continues in parallel. After an error or timeout, subscription routing backs off for a minute. Settings changes and shutdown close the router; an idle server closes after a minute.

Tests inject a scripted app-server and never use an owner's sign-in. Real subscription latency and account-specific Luna availability have not been verified.

## Voice paths

- GPT-Live remains the immediate speaking model. Its Luna drawer calls `ask_thinker`, which posts to `/api/thinker`. That enters `Services.turn` and the same model/effort router as typed turns. Routing does not hold GPT-Live audio or its local page tools.
- On this Mac, STT finishes and posts one transcript to `/api/chat`. `spokenTurn` starts the optional quick spoken reply beside `Services.turn`; Luna routing gates only the thinker. The saved acknowledgment and the quick reply's Kokoro queue do not wait for routing. Completed thinker text still streams into the existing sentence/TTS queue.
- An interruption still carries the spoken mark. Duplicate transcript submission starts neither a second router call nor a second thinker. Playback arbitration, echo suppression and cancellation stay with the voice pipeline.
- The local listener-reaction judge is separate: it still uses the selected Decision API and falls back to neutral saved audio. The separate quick reply currently needs an OpenAI API key or Claude sign-in; a ChatGPT-only setup uses the saved acknowledgment and then the thinker result. Luna's subscription router does not supply spoken replies.

Verified 2026-12-15 with scripted routing and model drivers: both voice handoffs select the routed model and effort; quick local speech returns while routing is pending; a duplicate STT turn is claimed once. The related GPT-Live, local voice, interruption, acknowledgment, playback, ears and turn-taking suites pass. These are software checks, not a live microphone, hosted GPT-Live or subscription latency measurement.
