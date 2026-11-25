// Fixed facts about the machine, shared by the worker and the files in container/ that a machine is built from.
import { INTERNAL_HOST } from "../net/policy.ts";

export const USER = "1000:1000";
export const HOME = "/home/egg";
export const WORKSPACE = "/workspace";
export const LIBRARY = "/workspace/library";
export const EGG_DIR = "/workspace/.egg";
export const BIN = "/opt/egg/bin";
/** Where each agent keeps its settings and its sign-in: in the workspace, so both are saved with it. */
export const CONFIG_DIR = { claude: `${EGG_DIR}/claude`, codex: `${EGG_DIR}/codex` } as const;
/** How a built machine starts, from its snapshot. */
export const ENTRYPOINT = ["/usr/bin/tini", "--", `${BIN}/egg-entry`];
/**
 * Cloudflare's own plain image: Node on Debian. Nothing is built or pushed, so a deploy needs no Docker. A
 * machine starts from this once, builds itself with container/bootstrap.sh, and is snapshotted.
 */
export const MANAGED_IMAGE = "cloudflare/debian-trixie";
/** How the plain image starts, before anything of Egg's is in it: ready at once, then idle for exec. */
export const FIRST_ENTRYPOINT = ["bash", "-c", "cat /proc/sys/kernel/random/boot_id > /run/egg-ready; exec sleep infinity"];
export const BOOTSTRAP = "/opt/egg/bootstrap.sh";
export const BUILD_LOG = "/var/log/egg-build.log";
/** The worker's interception certificate. It is new on every start, so the entrypoint trusts it each time. */
export const CA = "/etc/cloudflare/certs/cloudflare-containers-ca.crt";
/** The VNC ports in the machine, local to it. The worker reaches them through a process, never over the network. */
export const SCREEN_PORT = { control: 5900, view: 5901 } as const;

/** Caches are not worth carrying to R2. Sign-ins (cookies, local storage) stay in. */
/** As tar patterns: a star crosses folders, and a pattern with no leading dot matches at any depth. */
export const BACKUP_EXCLUDE = ["./.egg/chromium/*/Cache", "./.egg/chromium/*/Code Cache", "./.egg/chromium/*/GPUCache", "./.egg/runs", "./.egg/claude/projects", "./.egg/codex/sessions", "node_modules/.cache"];

/** exec passes only what it is given, so every command gets the same environment. The machine holds no keys. */
export function machineEnv(hatchling: string, model: string): Record<string, string> {
  const api = `http://${INTERNAL_HOST}/h/${hatchling}`;
  const bundle = "/etc/ssl/certs/ca-certificates.crt";
  return {
    HOME, USER: "egg", LOGNAME: "egg", SHELL: "/bin/bash", LANG: "C.UTF-8", TERM: "xterm-256color", DISPLAY: ":1",
    PATH: `${BIN}:${HOME}/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`,
    EGG_HATCHLING: hatchling, EGG_API: api, CLAUDE_CONFIG_DIR: CONFIG_DIR.claude, CODEX_HOME: CONFIG_DIR.codex,
    // Every provider is reached through the worker, which adds the real key. These stand in for it. An agent
    // the owner signed in to inside the machine sends its own sign-in instead, through the same door.
    ANTHROPIC_BASE_URL: `${api}/model/anthropic`, ANTHROPIC_API_KEY: "kept-in-the-worker", ANTHROPIC_MODEL: model,
    OPENAI_BASE_URL: `${api}/model/openai/v1`, CODEX_API_KEY: "kept-in-the-worker",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", IS_SANDBOX: "1", DISABLE_AUTOUPDATER: "1",
    NODE_EXTRA_CA_CERTS: CA, SSL_CERT_FILE: bundle, CURL_CA_BUNDLE: bundle, GIT_SSL_CAINFO: bundle, REQUESTS_CA_BUNDLE: bundle,
  };
}
