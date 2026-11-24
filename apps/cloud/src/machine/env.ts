// Fixed facts about the machine, shared by the worker and the base image in container/.
import { INTERNAL_HOST } from "../net/policy.ts";

export const USER = "1000:1000";
export const HOME = "/home/egg";
export const WORKSPACE = "/workspace";
export const LIBRARY = "/workspace/library";
export const EGG_DIR = "/workspace/.egg";
export const BIN = "/opt/egg/bin";
export const ENTRYPOINT = ["/usr/bin/tini", "--", `${BIN}/egg-entry`];
/** The worker's interception certificate. It is new on every start, so the entrypoint trusts it each time. */
export const CA = "/etc/cloudflare/certs/cloudflare-containers-ca.crt";
export const SCREEN_PORT = { control: 6080, view: 6081 } as const;

/** Caches are not worth carrying to R2. Sign-ins (cookies, local storage) stay in. */
export const BACKUP_EXCLUDE = [".egg/chromium/**/Cache/", ".egg/chromium/**/Code Cache/", ".egg/chromium/**/GPUCache/", ".egg/runs/", "node_modules/.cache/"];

/** exec passes only what it is given, so every command gets the same environment. The machine holds no keys. */
export function machineEnv(hatchling: string, model: string): Record<string, string> {
  const api = `http://${INTERNAL_HOST}/h/${hatchling}`;
  const bundle = "/etc/ssl/certs/ca-certificates.crt";
  return {
    HOME, USER: "egg", LOGNAME: "egg", SHELL: "/bin/bash", LANG: "C.UTF-8", TERM: "xterm-256color", DISPLAY: ":1",
    PATH: `${BIN}:${HOME}/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`,
    EGG_HATCHLING: hatchling, EGG_API: api,
    ANTHROPIC_BASE_URL: `${api}/model`, ANTHROPIC_API_KEY: "kept-in-the-worker", ANTHROPIC_MODEL: model,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", IS_SANDBOX: "1", DISABLE_AUTOUPDATER: "1",
    NODE_EXTRA_CA_CERTS: CA, SSL_CERT_FILE: bundle, CURL_CA_BUNDLE: bundle, GIT_SSL_CAINFO: bundle, REQUESTS_CA_BUNDLE: bundle,
  };
}
