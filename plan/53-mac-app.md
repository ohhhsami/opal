# 53 · Opal.app for another Mac, and the check before Opal starts

Serves E15 (nothing to set up by hand, no command line) and E16 (one bar, a percent, nothing else).

## What the other person gets

One file: `Opal-arm64.zip` (or `-x64`, `-universal`), holding `Opal.app`. No repository, no plan, no terminal. They unzip it, open it, and the first run fetches what is missing behind a small window: the mark, "Setting up", a bar and its percent. When Opal answers, the window closes and the room opens. From there the onboarding (plan/48) does the rest.

Built by `pnpm app --standalone` in staging: from the copy in use by default, from staging with `--here`. Output in `apps/desktop/out/standalone`.

Where they get it: the repository's Releases page. `.github/workflows/mac-app.yml` builds both zips on every `release-*` tag pushed (`git push --tags` after `pnpm release`), or by hand from the Actions tab, and puts them on a release of that name. The repository's README links there. The app carries the code as files, so it is not hidden from someone who looks inside.

## What the app carries

- The wrapper (`main.js`), its setup (`setup.js`, `latest.js`, `fetch.js`, `setup-window.js`, `setup.html`, `setup-page.js`, `setup-preload.cjs`).
- `Contents/Resources/opal.tar.gz`: Opal's code as git knows it (committed or not, ignored files left out), with the built page, marked as the copy in use. Left out: `plan/`, root `scripts/`, `.claude/`, tests, `AGENTS.md`, `CLAUDE.md`, `README.md`, `Opal.command`, the web and desktop sources, `.env*` and `.dev.vars`.
- `opal.json`'s `bundle`: the build (the release's tag, or `staging-<sha>-<time>`) and the Node and pnpm majors the code asks for (`engines.node`, `packageManager`). No tool version is fixed at packing time.

## Always the newest

What is fetched is the newest at the time of fetching (`latest.js`), each checked against the hash its own site publishes:

| Piece | Newest | Hash from |
|---|---|---|
| Node | the first stable in nodejs.org's `index.json` at or above `engines.node` | that release's `SHASUMS256.txt` |
| pnpm | npm's `latest-<major>` for the `packageManager` major, which the lockfile is written for | npm's `integrity` |
| git | GitHub Desktop's `dugite-native` latest release | the release asset's `sha256` digest |
| Chrome | Google's stable dmg, which updates itself afterwards | Google's signature |

Each lives in `<runtime>/<kind>-<version>`, and `<runtime>/<kind>` links to the one in use; `<runtime>/bin/pnpm` runs it as a command. Once a day while Opal runs, anything newer is fetched beside the one in use and the link switched, so the next start uses it (`<runtime>/checked` is the day's stamp; offline, it tries the next day). Versions no longer linked are removed at a start, never while Opal runs.

## The first run

Everything lives in `~/Library/Application Support/Opal`: `opal/` (the code), `runtime/` (above), `store/` (pnpm's). Workspaces and keys go where the copy in use keeps them: `~/Eggs`, `~/.egg`, port 4317.

| Piece | Fetched when | Weight |
|---|---|---|
| Code | the build differs from `opal/.opal-build` | 3 |
| Node | the app: none in `runtime`. A folder: neither the Mac's (at least `engines.node`) nor one in `runtime` | 12 |
| pnpm | the app: none in `runtime`. A folder: neither the Mac's (the `packageManager` major) nor one in `runtime` | 2 |
| git | no git on the login PATH, or only Apple's stub without the developer tools | 8 |
| Chrome | not in `/Applications` or `~/Applications`. Google's dmg, checked by `codesign` and Google's team id, copied to `/Applications` when writable | 20 |
| Packages | `node_modules/.pnpm/lock.yaml` differs from `pnpm-lock.yaml`: `pnpm install --frozen-lockfile`, progress read from its ndjson | 45 |
| Page | a folder only: no `apps/web/dist/index.html` | 10 |

Code, Node, pnpm, git and Chrome download side by side; packages follow code, Node and pnpm, and the page follows the packages. Each archive is checked against its hash and unpacks into a folder that appears only when whole. The bar is the weighted sum of what is needed and never goes back. Electron's binary is never fetched (`ELECTRON_SKIP_BINARY_DOWNLOAD`).

Chrome is the one piece Opal runs without (sign-ins to sites, rendering files): a failure there is logged and passed over. Any other failure shows one short reason ("No connection", "The disk is full", or the step's own) and Try again. Setup is idempotent, so quitting midway is safe.

A new build replaces the code and keeps `node_modules`, so an update installs only what changed. The daemon runs on the app's Node, with the app's git when the Mac has none, and the user's login PATH after them, so the agents the user installs are found. Opal launches Chrome from wherever `chromePath()` finds it.

The microphone and camera: the app asks macOS itself the first time the page wants them. Without macOS's yes the page sees no device at all, so a no opens System Settings, Privacy, at that row, and the page is refused (it says to allow the microphone).

Logs: `~/Library/Logs/Opal/setup.log` and `daemon.log`.

## The check in a folder

`Opal.command` checks before it starts anything, with the same `setup.js`. It first finds a Node at or above `engines.node` (the Mac's, else `.runtime/node`), and when there is none fetches nodejs.org's latest with `curl`, its hash checked, behind `Setting up Node NN%`. Then `scripts/ready.ts` names what is missing (`Missing  pnpm · git · Opal's packages`), fetches it behind one bar into `.runtime/`, and writes `.runtime/env.sh` for the daemon. On any failure it says the reason and what is still missing, and Opal does not start. Chrome alone is named and passed over. The daily check runs as `ready.ts --refresh`.

The app on the owner's Mac (a folder, not standalone) runs the same check behind its setup window when Opal is not already running.

## Limits

- Signed ad hoc. The other Mac refuses it the first time; they open it once from System Settings, Privacy & Security, Open Anyway. A Developer ID and notarization (an Apple Developer account) would remove that.
- Built for the packing Mac's kind; `--arch x64` or `--arch universal` for the others.
- pnpm stays on the lockfile's major (10), though npm's newest is 12. Moving needs the lockfile rewritten by the newer pnpm.
- Decision 10 in [13-open-decisions.md](13-open-decisions.md): a personal Claude subscription inside a distributed product needs the owner's word first.

## Testing

`OPAL_SUPPORT` moves the support folder. `OPAL_SETUP_BARE=1` treats the Mac as bare: login PATH `/usr/bin:/bin:/usr/sbin:/sbin`, the Mac's own git and Chrome not counted. `OPAL_CHROME_DIR` says where Chrome goes. With `EGG_PORT`, `EGG_HOME` and `EGG_CONFIG_DIR` in `.scratch/`, a whole first run is tried without touching the owner's Opal. The same variables, with `OPAL_NO_BROWSER=1`, try `Opal.command` on a copy of the code in `.scratch/`.
