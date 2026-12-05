# 46 · Reliable work and delivery

**Status — proposed for implementation in staging.** All eleven acceptance checks below are open. This plan serves E1, E2, E7, E8, E9 and E16.

**Decision.** A request survives the runs that work on it. Opal owns the request from intake through delivery. A helper run is one attempt at a step. The component responsible for the result supplies evidence of what happened. Opal uses that evidence when it reports back.

## Four architecture changes

| Change | Where responsibility moves | What to build |
|---|---|---|
| **A · Durable request coordinator** | From each runner, scheduler and channel handler to one request lifecycle. | Extend the request ledger with child steps, dependencies, a fixed reply destination, expected results and durable handoffs. Record an operation ID before dispatch. Track execution, verification and reply delivery separately. |
| **B · Shared artifact and decision records** | From session memory and separate file listings to workspace records with stable IDs. | Register original files and their locations, creators, dates, source requests and access. Attach decisions to the item they govern. Apply the current decision and check the expected revision when performing a change. |
| **C · Tested release pipeline** | From uploading directly to live paths to publishing an immutable candidate. | Package files, data and settings as one revision. Verify the intended visitor interaction against that candidate. Switch the live address only if the expected previous revision is still live. |
| **D · Room-owned game actions** | From each game client replacing shared state to the room accepting player actions. | Carry an action ID, player, room and game revision. The room validates, orders and records each outcome. Clients resume from the last acknowledged action. Keep the collaborative document editor on its existing CRDT path. |

The coordinator can run on the Mac or accept work through the cloud half while the Mac sleeps. Both halves use the same request identity and record which side accepted each step. Cloud proposals still reach the workspace through the local inbox. For a simple question, the reply itself can satisfy the request. For an action, the expected result determines what must be verified.

## Gap register and acceptance tests

| ID | Gap | Fix and architecture | Close only when this staging check passes |
|---|---|---|---|
| 1 | A helper cannot find its own history or files. | **B.** Index existing and new artifacts. Resolve the same IDs from chat and Library. Allow lookup of the helper’s own talks, runs and shared items. | Deliver a reading, restart both halves and ask in a fresh chat. The helper opens the original bytes. Repeat with a pre-migration file and verify unrelated conversations remain private. |
| 2 | An agreement never reaches the helper acting on it. | **B.** Store the owner’s decision on the affected item and enforce it at the action boundary. | Queue a publish, then agree with a different helper to keep the site private until Friday. The publisher checks the current decision before making it public. |
| 3 | A busy helper misses a message. | **A.** Persist the message before dispatch and track recipient acknowledgement. | Keep the recipient busy, restart it and replay delivery. It accepts the message once. The sender can see its outcome. |
| 4 | Delegation loses the original request or its sequence. | **A.** Keep the parent request and give each child its own result and dependencies. | Ask Opal to build, check and publish. Fail the check. Publishing stays blocked and the parent shows the outstanding step. |
| 5 | Replies or attachments go to the wrong conversation. | **A.** Capture origin channel, conversation, message and attachment IDs at intake. Use that route through delegation and delivery. | Interleave Telegram, Slack and a group attachment while work is busy. Send eleven follow-ups. Every accepted message survives and each reply reaches its origin. |
| 6 | A routine is missed or overwrites a newer edit. | **A + B.** Record each due occurrence in the owner’s time zone. Queue busy work and check the item revision before writing. | Run a Singapore-time routine during another task, edit its target and restart. The occurrence is accounted for once. The newer edit survives. A configured skip records its reason. |
| 7 | Opal says work is done without the requested result. | **A + B.** Verify the exact result linked to the request before reporting success. Return its ID or the blocker. | Ask for a private Markdown reading. A finding, status-only file, unrelated save or judge timeout leaves the request unresolved. A verified reading opens from the reply. |
| 8 | HTML passes locally but fails for visitors. | **C.** Make the requested interaction a test of the candidate in its published frame, with the intended visitor role and test data. | Submit the form as a visitor and verify the expected stored record. Break the submit action and confirm the candidate cannot advance. |
| 9 | Publishing exposes a partial or mixed site. | **C.** Stage a whole revision and switch the live pointer atomically. Keep assets addressable by revision and retain the rollback target. | Interrupt an upload and race two publishes. An open visitor page loads matching HTML and assets throughout. Rollback restores the previous complete revision. |
| 10 | Simultaneous moves erase each other. | **D.** Apply uniquely identified moves in the room and return accepted or rejected outcomes. Pin active rooms to a compatible game revision. | Two players change different squares, then contest the same move. Disconnect one, replay a move and republish. Both independent moves survive, the contested move follows game rules and neither client applies a duplicate. |
| 11 | Restart loses work or repeats an external action. | **A.** Persist intent before dispatch. Reconcile using the operation ID and destination receipt before retrying. | Crash after the destination accepts a send and before Opal records the reply. Recover it once where the destination supports reconciliation. Otherwise record the outcome as unknown and avoid an automatic duplicate. |

## Implementation handoff

| Order | Work in staging | Start here |
|---|---|---|
| 1 | Reproduce each gap on the current checkout. Extend the existing ledger and inbox. Route local and cloud intake, delegation and routine occurrences through the same lifecycle. Preserve existing requests and in-flight work across migration. | [Request ledger](../apps/daemon/src/runs/requests.ts), [helper talks](../apps/daemon/src/talks.ts), [cloud chat](../apps/cloud/src/run/chat.ts), [cloud scheduler](../apps/cloud/src/agent.ts) |
| 2 | Backfill artifact and decision references from evidence that exists. Preserve file IDs and links. Leave ambiguous ownership or historical decisions unresolved. Use the catalog for both discovery and opening. | [Saved work](../apps/daemon/src/runs/saved-work.ts), [cloud Library](../apps/cloud/src/machine/library.ts), [local import](../apps/daemon/src/cloud/local-half.ts), [routine delivery](../apps/cloud/src/run/delivery.ts) |
| 3 | Implement candidate verification and atomic promotion. Preserve existing public addresses, visibility, edit permissions and live content during migration. | [Publishing plan](34-publishing.md), [local publisher](../apps/daemon/src/publish/publish.ts), [network routes](../apps/cloud/src/network/router.ts) |
| 4 | Add the room action path for games. Preserve saved rooms and older clients across the transition. Exercise it with two independent clients. | [Published frame](../apps/cloud/frame/frame.ts), [room client](../apps/cloud/frame/room.ts), [site and room authority](../apps/cloud/src/network/site-object.ts) |

**Evidence for closure.** Add the staging test path and passing result beside each gap as it closes. Use the normal entry points and isolate external delivery with test destinations. Verify a reading after a fresh session, a publish from a visitor’s session, and a game from both players’ sessions. Update the owning runtime, channel or publishing plan in the same change as its implementation.
