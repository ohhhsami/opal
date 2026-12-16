# Why Opal could read Google while voice said it couldn’t

In the recorded session, Opal and both helpers used Google tools in Codex. Apps only showed the connections managed by Opal. The Gmail helper also requested a separate browser check.

![Google access through local Codex and the helper’s cloud browser](images/opal-app-access.svg)

## What happened

16 December 2026, Singapore time. The times below come from the dialogue, run events and canvas. They show what worked in this session. A saved card can remain after access changes.

| Time | Evidence |
|---|---|
| 00:30:16 | Voice reported trouble with Calendar. The first Calendar setup guide appeared at 00:30:36. |
| 00:30:43–00:31:56 | Two Opal runs listed calendars and searched events through `codex_apps.google_calendar`. One saved a note containing three events and source links. |
| 00:31:32–00:31:54 | Voice suggested signing in to Gmail and then said it still couldn’t see Gmail. Apps had a saved sign-in for `mail.google.com`. |
| 00:32:36–00:35:03 | Opal listed labels, searched mail and completed `codex_apps.gmail.batch_read_email`. A separate run described the helper’s read access as unverified. |
| 00:35:20–00:36:53 | The Gmail helper joined. Opal saved two Gmail notes. The helper’s first cloud request exceeded the 4,000-character tool limit. Its shorter retry triggered a Codex sign-in request before the browser could open Gmail. |
| 00:38:29 | The helper’s cloud activity recorded a successful ChatGPT sign-in. |
| 00:39:00–00:39:17 | The planner helper listed calendars and searched events through Codex. Calendar was still absent from Apps and the setup guide was still pending. |
| 00:39:48–00:40:19 | The Gmail helper still asked for ChatGPT sign-in. A later local run by the same helper listed Gmail labels through Codex. That leaves the cloud browser unverified. |

## Before the update

| Code | What it does |
|---|---|
| [Apps](../apps/web/src/views/useApps.ts) · [Website removal](../apps/daemon/src/cloud/logins.ts) | Lists Opal’s catalog and saved websites. Removing a website deletes that hostname’s saved session. It leaves the separate Codex connection available. |
| [Setup check](../apps/daemon/src/runs/setup-app.ts) · [Setup queue](../apps/daemon/src/runs/setup-queue.ts) | For Gmail and Calendar, `offer_setup` checks the saved website. A missing login can trigger a guide before a read. A Codex read does nothing to clear it. |
| [Codex](../apps/daemon/src/runs/codex.ts) · [Agent driver](../apps/daemon/src/runs/acp.ts) · [Opal API](../apps/daemon/src/runs/app-tool.ts) | The local agent can have tools beyond Opal’s own tool list. The delegation check on `/api/apps/run` does not cover those calls. The driver records tool names and completion. The [condensed log](../apps/daemon/src/runs/run-log.ts) shows many of them as “looking around”. |
| [Bus and delegation](../apps/daemon/src/runs/tools.ts) · [Cloud handoff](../apps/daemon/src/cloud/errands.ts) | The helper calls `computer`. [Model access](../apps/daemon/src/cloud/local-half.ts) is checked first. On missing sign-in, the handoff returns a message and removes the queued task. Signing in later does not resume that task automatically. |
| [Browser approval](../apps/cloud/src/inside-login.ts) | Once running, the cloud helper can call `site_open`. The browser needs a saved login and approval, which can carry over in the same conversation. A local Codex read grants neither. |
| [Live voice](../apps/daemon/src/voice/turn.ts) · [Voice instructions](../packages/voice/src/session.ts) · [Narration](../apps/web/src/stage/narration.ts) | Voice receives a handoff receipt and instructions to wait. Replies arrive later as bubbles. There is no shared check that prevents voice from announcing failure while another run is still working. |

## Shared app access (E7–E11, E16)

Apps owns the connections. Opal, voice and every helper use the same [connection facts](../packages/schema/src/app-access.ts). Opal delegates the task, including a simple lookup. A helper waiting for approval to make a change or for its own model sign-in leaves the app connected.

**Setup** requires a matching cloud worker for versioned tasks. Update the worker before releasing the Mac app. Older workers can still report connections. Opal holds back work they cannot verify. Website sign-ins already saved in Apps remain available. For automatic renewal, save the sign-in once from the updated Mac. Each site has a separate local Chrome profile. A Mac can renew only a version it saved.

- The [Apps check](../apps/daemon/src/cloud/app-access.ts) reads direct connections and saved websites together. Voice can start while the check runs. The first request waits for the result. A timeout means access is unknown. The newest revision wins when answers arrive out of order.
- The [handoff](../apps/daemon/src/runs/app-handoff.ts) checks helper permissions and carries the selected connection version through approval and retry. If Opal only checks setup, it gets one more chance to delegate a connected read.
- “Check email” selects Gmail when it’s the only connected mailbox. Confirming the connection during a pending read keeps the original helper request in that conversation. A different account or a new search needs a fresh check.
- The [cloud helper](../apps/cloud/src/run/app-access.ts) records which connection it used. The [Mac](../apps/daemon/src/cloud/app-delivery.ts) checks that evidence before accepting a proposal or returning an answer. A removed or replaced connection leaves the request open. An outage delays verification without repeating the task.
- Connected reads and saved sign-ins are available without another approval, including on helpers whose old settings said Ask. Never and website limits still apply. Changes, payments and takeovers keep separate controls.
- Before the helper starts, the browser opens the selected website. Other saved sites open on demand with `site_open`. Switching between sessions that share a cookie domain clears the previous session first. Run cleanup removes the sessions before saving the computer. An open tab alone cannot verify a read.
- Gmail, Drive and Calendar each use the first account in their own Opal browser profile. The [Mac](../apps/daemon/src/logins/google-app.ts) checks the selected service before saving or renewing. When the Google account button identifies one address, Opal keeps its hash inside the encrypted sign-in. An older sign-in can gain this check on renewal. If the card suggests an update, use **Apps → Update sign-in** for that site.
- If Google asks for verification, Opal tries the Mac’s sign-in and renewal. The helper [keeps the sign-in tab open](../apps/cloud/src/run/site-challenge.ts) if needed. Choose **Open screen**, sign in with the saved account and choose **Done** when the service opens. **Not done** stops the task. A different account cannot replace a matched account here.
- When the card says **Done** saves the sign-in, the [worker](../apps/cloud/src/inside-login.ts) checks the account and [stores the verified session](../apps/cloud/src/logins/logins.ts) encrypted for that site. Eligible helpers try it first on later tasks. The browser is still cleared after each task. A Mac refresh keeps the verification for the same account. Replacing or removing the sign-in in Apps clears it. Google can still require verification again.

```mermaid
flowchart TD
    A[Owner asks Opal or a helper] --> B{Apps checks the connection}
    B -->|Unavailable| C[Offer Check again]
    C --> B
    B -->|Missing| D[Pause the request and show one guide]
    D -->|OK| E[Owner connects in Apps]
    E --> B
    D -->|Not now| F[Keep work open for a manual retry]
    B -->|Connected| G[Delegate the original request to a helper]
    G --> H{Helper computer ready?}
    H -->|Model needed| I[Owner signs in for this helper]
    I --> H
    H -->|Ready| J{Helper has permission?}
    J -->|Blocked| M[Stop]
    J -->|Read| L[Use the connected app or saved website]
    J -->|Change| K[Check approval for the change]
    K -->|Allow| L
    K -->|Deny| M
    L -->|Purchase| N[Require separate wallet approval]
    N -->|Allow| O[Check the receipt]
    N -->|Deny| M
    L -->|Other task| P[Verify the result]
    O --> P
    P --> Q[Reply in the original conversation]
```

- [Setup](../apps/daemon/src/runs/setup-offer.ts) pauses an explicitly blocked task. [OK](../apps/daemon/src/runs/setup-reply.ts) opens the guide. [Resume](../apps/daemon/src/runs/setup-work.ts) checks the request and workspace account again. The helper’s [pending handoff](../apps/daemon/src/cloud/errands.ts) can continue after model sign-in if it never launched.
- [Cloud approvals](../apps/cloud/src/inside-apps.ts) apply the helper’s access limits. A one-time change covers the original arguments. [Website access](../apps/cloud/src/inside-login.ts) checks the task, account version and helper permissions. Removing a login asks the [cloud](../apps/cloud/src/hub.ts) to stop the run using it. [Wallet](../apps/cloud/src/inside-pay.ts) requires a separate decision. Filling a form cannot confirm an order.
- Opal disables Codex Apps in its model launches, uses strict MCP settings for Claude and declines external MCP permission requests it recognizes from other ACP clients. Custom clients, unrestricted terminals and an already signed-in browser can have independent access. This update does not isolate those environments or revoke a provider’s Google session. Website cookies can span multiple services on one domain.
- [Voice](../packages/voice/src/session.ts) is instructed to wait for confirmed results. Speech remains model-generated. The canvas keeps earlier results. Saved sign-ins support on-demand browser work. [Heartbeat](../apps/daemon/src/runs/setup-offer.ts) still needs a supported reader and separate permission.

Tests use simulated accounts and approvals in [voice and delivery](../apps/daemon/test/app-delivery.test.ts), [worker access](../apps/cloud/test/app-access.test.ts), [setup](../apps/daemon/test/setup-work.test.ts), [handoff](../apps/daemon/test/errands.test.ts), [website access](../apps/cloud/test/logins.test.ts), [actions](../apps/cloud/test/app-actions.test.ts) and [wallet](../apps/cloud/test/wallet.test.ts).
