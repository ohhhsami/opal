# 47 Logins

What this file decides: a helper signed in to a website as the owner (a shop, a bank's portal, any account) without the owner typing anything into Opal and without any password being kept. Serves E1, E8, E15 and E16 in [00-brief.md](00-brief.md). The machine and its browser are in [09-cloud-halves.md](09-cloud-halves.md); the wallet, whose cards work the same way, is in [44-wallet.md](44-wallet.md).

What the assistant may do here alone, must ask about or may never do is its access row "Sign in to sites" ([56-helper-charter.md](56-helper-charter.md)).

Decided by the owner on 2026-12-06: sign in once in a browser Opal opens, keep the session and never the password, ask the owner before a helper signs in, and when a session has run out renew it from the Mac's browser, which is still signed in. The same day: one yes for a site covers the conversation's work for 2 hours, because every piece of work asked again and nothing got done.

Since 2026-12-09 a login is one of three ways in ([58-connections.md](58-connections.md)): its row is in Settings, Apps, beside the apps, and a run also reaches it as the `site_open` tool of the `apps` MCP server.

## Signing in, on the Mac

- The Apps page (Settings, Apps, Open): a site typed in its search shows Sign in on it. Opal opens its own Chrome window on this Mac at that site. The owner signs in there as usual, with a code, a passkey or "Sign in with Google" if the site asks.
- Opal's Chrome has a profile of its own in the config folder (`logins-chrome`), kept between sign-ins. It is not the owner's everyday Chrome and holds only these sign-ins. On the shared worker each Opal account gets a distinct profile. The window is a bare Chrome: no debugging port and nothing attached while the owner signs in. A debugging port alone makes Chrome tell every page it is automated (`navigator.webdriver`), and Google then refuses "Sign in with Google" with "This browser or app may not be secure".
- The app’s centred pop-up stays open in Opal with “I’ve already signed in” and Cancel (E16). Confirming or quitting Chrome keeps the session. Cancel keeps nothing. Closing the last window on a Mac leaves Chrome running, so the owner still confirms in Opal. Reopening Apps returns to any sign-in in progress.
- Opal quits the window with an interrupt, which writes its cookies to the profile first (a TERM signal loses those under 30 seconds old). Chrome always starts with `--restore-last-session`, so session cookies outlive a quit. The session is then read from the same profile opened without a window, which reopens the window's last tabs.
- What is kept: the cookies and the page storage of the site's own domain, and of the domain the last page was on when that differs. Never a password, never the owner's other sites.
- The session goes once to the linked copy's worker ([50-shared-reach.md](50-shared-reach.md)) and is sealed in the Hub under a seal name of its own (`login:<site>`), like a card. This Mac keeps nothing but Opal's Chrome profile.
- A saved login gets a white tick in a solid green circle. Its pop-up offers Sign in again and Remove. One login per site, up to 30. Saving a site again replaces it.

## Renewing

- When a helper finds a session has run out, the worker nudges the Mac. The Mac opens Opal's Chrome without a window at that site, which is still signed in there, and sends the fresh session up. The helper waits for it, up to a minute, and goes on without a second card.
- Every 12 hours while Opal runs, the Mac renews each login the same way, so a session in the worker is rarely old.
- When the Mac's Chrome is signed out too, or the Mac is asleep, the helper asks the owner with `egg-approve` to take over the screen and sign in, or to sign in again in Settings.

## In the machine

```
egg-login <site>             asks the owner when no yes covers it, then opens the site signed in, in the browser on screen
egg-login <site> --renew     the session ran out: renews it from the Mac and opens the site again
```

1. The run calls `egg-login <site>`. The brief lists the saved sites under Tools.
2. An approval card: `Sign in to <site>`, with when it was saved and, for work in a conversation, `Covers this conversation for 2 hours`. Once or Deny. Never Always, wherever it is answered (the `ONCE_ONLY` actions, with payments). No card when a yes already covers it (below).
3. On Once, the worker opens the session and hands it to `egg-login.mjs` on its input (never its command line, a file or a log). The program attaches to the machine's Chromium, adds the cookies and the page storage, and opens the site in a new tab.
4. A visible password field on that page means the session ran out: the worker renews it as above and the program tries once more.
5. It prints that the site is open with the owner's saved session, how many cookies were added and that no password field shows, never their values. So a helper never reads the result as "not signed in".

- **A yes covers the conversation.** A yes to `Sign in to <site>` holds for that site in the conversation the work was asked in, for 2 hours from the yes: every run of that work, the next piece of work there, and a helper woken by its computer's answer ([09-cloud-halves.md](09-cloud-halves.md)) sign in without a new card. The Mac sends the conversation with each task (`scope`); the worker keeps it with the run and looks for a yes in it (`yesInScope`, `YES_COVERS_MS`). Another site, another conversation, or after 2 hours: a new card.
- Work with no conversation (a routine, a webhook, an app event) asks every time, and its yes is spent by that login. `--renew` in the same run needs no new card.
- A payment is never covered this way: one yes, one payment ([44-wallet.md](44-wallet.md)).
- When the run ends, and when a run starts after one that was cut short, the worker removes the cookies and page storage of every site signed in to during the run from the machine's browser, before the workspace is saved. So no session sits in a backup: the next run puts it back from the worker, with a card unless a yes covers it.

## What this guards, and what it does not

- No password is kept anywhere. A session can be ended by the owner from the site itself (sign out everywhere), and it runs out on its own.
- The session is never in a brief, a file, a log, a command line, the vault or a run's words.
- Once in the browser, a run's browser tools act as the owner on that site for the rest of the run. Every login is under the owner's yes, naming the site: its own, or the one given in that conversation in the last 2 hours. A wrong yes is stopped by removing the login in Settings.
- One session used in two browsers: a site that ends the other copy when it sees a second one may sign the Mac out. Sign in again fixes it.

## Not done

- Sessions kept in IndexedDB (some single-page apps).
- Choosing among several accounts on one site.
- Renewing from the Mac's everyday Chrome: Opal never reads it.

## Built

2026-12-06.

- Mac: `apps/daemon/src/logins/` (Opal's Chrome, signing in, renewing), routes in `apps/daemon/src/cloud/logins.ts`, its tiles on the Apps page (`apps/web/src/views/AppsPage.tsx`, `useApps.ts`).
- Worker: the sealed store in `apps/cloud/src/logins/`, `egg-login` in `apps/cloud/src/inside-login.ts`, the nudge to the Mac through the Hub.
- Machine: `container/bin/egg-login.mjs`.

Proven by tests (`apps/cloud/test/logins.test.ts`, with the yes that covers a conversation, another site, another conversation, after 2 hours and work with none; `apps/daemon/test/mac-logins.test.ts`), `egg-login.mjs` against a real Chrome (`EGG_BROWSER_TEST=1`, `login.browser.test.ts`), Opal's Chrome against a real Chrome (`EGG_BROWSER_TEST=1`, `apps/daemon/test/chrome.browser.test.ts`: the window reports `navigator.webdriver` false, session and persistent cookies outlive its quit and are read without a window), and the row in the Browser pane against a stand-in cloud, Opal's Chrome opened and closed. Not proven: a real site, the deployed worker, a real machine.
