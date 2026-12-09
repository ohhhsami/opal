# 55 Computer use

What this file decides: how Opal uses the Mac's apps, and how helpers use their cloud computers' apps. Decided by the owner on 2026-12-09.

## The driver

cua-driver, from trycua/cua (MIT), a Model Context Protocol server. It reads apps through the accessibility tree and acts by clicks, keys and typing, without taking the owner's cursor. The same program runs on macOS and Linux.

It comes from GitHub releases tagged `cua-driver-rs-v<version>`, kept current like the agents ([54-kept-programs.md](54-kept-programs.md)). Every release is marked a pre-release; drafts are skipped. Each release file has a sha256 that GitHub records. Its own update check and telemetry are off (`CUA_DRIVER_RS_UPDATE_CHECK=false`, `DO_NOT_TRACK=1`).

## On the Mac: Opal only

- Settings, Computer: Off (default) or On. On fetches the driver at once.
- The daemon starts `cua-driver mcp --direct` itself, outside the runs' sandbox, one for all runs (`computer/driver.ts`).
- Its tools reach Opal's runs as Opal tools named `computer_<tool>`. So Claude and Codex get them with no rule of their own. Helpers on the Mac do not get them (E8).
- Left out: cursor looks, the driver's settings and self-checks.
- Pictures it returns are shown with the answer.

## Mac permissions

macOS asks the app that started the daemon for Accessibility and Screen Recording: Opal.app, or Terminal in staging.

- Opal.app tells the daemon what macOS allows, on start and when its window comes back (`/api/computer/allowed`).
- Settings, Allowed: in Opal.app an Allow button asks macOS, and opens System Settings when the answer was no. Elsewhere macOS asks on first use.
- A new yes takes effect in a new driver, so the daemon stops the old one.

## On a cloud computer: every helper

- `bootstrap.sh` installs a pinned cua-driver for the machine's processor, checked by sha256, plus the accessibility bus.
- `egg-desktop` starts one session bus at `/tmp/.egg-bus` and the accessibility bus before the window manager, so every app from the taskbar is readable. Chromium runs with renderer accessibility.
- `egg-computer-mcp` starts the desktop and runs `cua-driver mcp` on display `:1`.
- It is the `computer` server beside `browser` in `mcp.json` (Claude) and in `egg-run`'s Codex config. Not on offline runs.
- The owner watches it on the same screen as the browser ([52-private-links.md](52-private-links.md)).

## Not verified

Built 2026-12-09. The Mac path is tested with a stand-in driver. The real driver on a Mac and on a live cloud machine has not been run here.
