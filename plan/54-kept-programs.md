# 54 Kept programs

What this file decides: how Opal keeps the agent programs it starts current without a release, and how a new agent program joins. Decided by the owner on 2026-12-09. Computer use's driver is kept the same way ([55-computer-use.md](55-computer-use.md)).

## Why

Claude Code and Codex release almost daily. A fix in either used to wait for an Opal release. Now Opal fetches them itself, and a run starts the newest copy that passed its check (E10, E15).

## The pipeline

One list, `programs/catalog.ts`. A program says:

| Field | Says |
|---|---|
| `source` | Where new versions come from: an npm package and tag, or a GitHub repository's releases and tag prefix |
| `build` | Which package or archive is made for this computer, or none |
| `inside` | Where the program is inside it |
| `shipped` | The copy in Opal's own folder, the floor |
| `override` | An environment variable naming a copy, which always wins |
| `optional` | Fetched only while the owner wants it |

Adding the next agent program is one entry there, plus the line in its driver that asks `chosenFile` for its path.

## A check

1. Shortly after the daemon starts (2 minutes), then hourly, and when the owner presses Check in Settings.
2. Ask the source for the newest version. Skip it when it is not newer than the kept or shipped copy, or when it is on the program's bad list.
3. Download it and check its checksum: npm's sha512 integrity, or the sha256 GitHub records for each release file. No checksum, no install.
4. Unpack it to its own folder and run it with `--version`. It must say its version, else it goes on the bad list.
5. Write it as the kept copy. The one before stays as `previous`.

Runs under way keep the copy they started. Older folders are pruned only while no run is busy.

## Where

`programs` beside Opal's keys (`~/.egg/programs` in use, `.staging/programs` in staging), `EGG_PROGRAMS_DIR` to name another. Not in a workspace: no backup holds 200 MB of programs.

## Going back

Settings shows each program's version and where it came from. Back makes `previous` the copy in use and puts the version left on the bad list, so it is not fetched again. A shipped copy newer than the kept one wins, so a release never goes back.

## Their own updaters

Off. `DISABLE_AUTOUPDATER=1` for Claude Code. Codex has none in non-interactive use.

## Cloud machines

`egg-agents`, started by `egg-entry`, looks at most once every 20 hours while no agent runs: `npm view` the newest, install it, and it must answer `--version`, else the version before is put back. `bootstrap.sh` pins the versions a new machine starts on.

## Durability

A run's agent session id is saved as soon as the agent has one (the `session` event). A run cut off by a restart or a crash resumes that same session, so the agent keeps what it read and did ([46-work-delivery.md](46-work-delivery.md)).
