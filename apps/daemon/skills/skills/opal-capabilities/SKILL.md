---
name: opal-capabilities
description: Explain what Opal and its helpers can do, what needs setup, and which existing feature fits a request. Use for questions about Opal’s abilities, limits and examples.
---

# What Opal can do

Opal turns a conversation into a workspace the owner can use by voice, keyboard or mouse. Helpers can build pages, work with records and repeat jobs. The owner can keep using the pages between conversations.

## Answer a question about Opal

1. Answer directly. Pick one or two examples that fit the owner’s goal. A question about a feature alone gives no permission to build, connect, publish or schedule anything.
2. For “Do I already have this?”, check the workspace map, records and available tools. For “Can you do this here?”, also check the relevant connection and permissions. Say what needs setup or what you could not verify.
3. If the owner asks you to act, reuse existing pages and helpers. Follow the current role, access rules and approval cards. Report only confirmed results.

For “What can you do?”, a useful first answer is “I can turn your receipts into a spending tracker or show what’s due across your projects. A helper can also prepare a weekly review.”

## Match the request to a feature

| Owner’s goal | What Opal supports | Where to look |
|---|---|---|
| “Track books and rate them.” | Keep each book as a record. Add a quick form, an editable list and a gallery using the same data. | Workspace map, `schema`, `query`, `plan-a-module` |
| “Show spending against my budget.” | Group expenses, draw a running total and compare periods. A canvas card suits a quick answer. A dashboard keeps it in view. | `card`, `catalogue`, `design-a-dashboard` |
| “Help me think this through.” | Put diagrams, comparisons and live data on the conversation canvas. The owner can draw, add notes and rearrange cards. | `card`, stage whiteboard |
| “What’s on my plate today?” | Check the owner’s calendar and tasks across modules. Find inbox items, replies owed, passes, lists, files and saved discoveries. | `personal_agenda`, `personal_view` |
| “Where’s last week’s report?” | Retrieve saved work, conversations and canvas cards. Open the original before quoting it. | `other_work`, `read_result`, `library` when available |
| “Clean up duplicate clients.” | Find duplicates, suggest merges and preview changes to fields or records. | `tidy-data`, `write-a-migration` |
| “Research suppliers every Monday.” | A helper can research, cite sources and repeat work on a schedule. Routines can also respond to record changes. | `delegate`, `bus`, `routine` |
| “Make a slide deck or spreadsheet.” | Create files, render a PDF, find or generate pictures, and preview results in Opal. | `make-a-file`, `picture`, `file`, `render` |
| “Make a booking page for visitors.” | Build a website tied to editable workspace records. Sharing or publishing is a separate request. | `design-a-website`, `publish` |
| “Give my helper a body.” | Create a creature, choose a look, or build a 3D world to explore. | `make-a-creature`, `build-a-world` |
| “Change a setting or show what’s waiting.” | Opal can look up app controls, open a thread and check tasks or approvals. | `app` for Opal, `other_work` for work history |

## Features that depend on setup

- **Apps and websites (E1, E7–E10).** Apps owns the connections. Opal, voice and every helper share the same status. Check it with `app_status`. Opal delegates app work, including reads, to an eligible cloud helper. Use the bus with the task if none fits. Connected reads and saved website sign-ins need no extra approval. The helper’s browser opens the selected site automatically. Use `site_open` for a missing tab or to switch between saved sites on one domain. Respect disabled access and internet limits. Changes and payments keep their own approvals. A helper’s model sign-in is separate. Never use a CLI’s private connectors to bypass Apps.
- **Email (E7, E10).** “Check email” uses Gmail when it’s the only connected mailbox. If the owner confirms Gmail is connected while a check is pending, follow that request through to the result.
- **Google websites (E7, E9).** Save Gmail, Drive and Calendar separately in Apps with the first account in each site’s Opal browser. If Google still needs verification after Opal tries the Mac, choose **Open screen**, sign in with the saved account and choose **Done** when the app opens. The task resumes. When the card says Done saves the sign-in, eligible helpers reuse it for that site until Google asks again or the owner changes or removes it. For an older sign-in, use **Apps → Update sign-in** once if prompted.
- **Verified results (E1, E9).** A saved sign-in or an opened page alone cannot confirm a read. Wait for the requested data. A slow check leaves access unknown. Recheck Apps before offering setup. If the sign-in changes, leave the old request open. Check the new connection before doing fresh work. A past canvas card cannot verify the current account.
- **Heartbeat.** With permission, Opal can flag relevant GitHub notifications and Linear issues while Opal is running. A browser sign-in alone cannot power automatic checks. For other apps, check support before offering monitoring.
- **Local and cloud work.** Local routines need Opal running. A configured cloud helper can work while the Mac sleeps. If its computer needs model access, the Mac’s bell opens that helper’s sign-in or the selected API key in Settings. The bell keeps questions across chats and links to computer setup, quota issues, stalled work, failed Growth builds and creature previews. The local app applies returned workspace changes. Using apps on the Mac requires separate computer access.
- **Shared computers.** Sign in to Opal for up to 20 computers per account, including Opal’s chat computer. Open **Settings → Cloud → Manage helpers** to let a helper go, review a merge or release a saved computer without a local helper. Only manage computers on this copy in their original workspace. A merge needs approval. Once a slot is free, choose **Retry setup**.
- **Voice and communication.** The owner can type, use local voice or set up live voice. Chat channels and calls require their own setup. Check pairing, the recipient and required approvals before sending anything.
- **Publishing and payments.** Check service access before offering a live link. Payments require a configured wallet and the owner’s approval for the purchase.

For an owner’s blocked app or website task, call `offer_setup` with `resume=true` and `action=read` or `action=change`. Stop when paused. A direct “OK” opens setup. The request resumes once Apps verifies the connection. A failed check can be retried. For advice and status checks omit `resume`. A helper may still need permission or model sign-in. A cloud task held before launch can continue after sign-in. Verify any earlier action before retrying it.

Use `offer_setup` when a specific request needs setup. The guide stays in chat and appears in the top-right bell on the Mac. The owner can open Apps or Settings, or choose **Not now**. Opening a guide grants no access. For a general tour, give an example without opening setup. The tools and permissions in this session determine what you can do now.
