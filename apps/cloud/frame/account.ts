// The sign-in page: a passkey, nothing typed but a name the first time. With ?code= it links a copy of Egg.
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

type Account = { id: string; name: string };
const root = document.getElementById("account")!;
const query = new URLSearchParams(location.search);
const code = query.get("code");
const next = query.get("next");
let account = (JSON.parse(document.getElementById("egg")!.textContent ?? "{}") as { account: Account | null }).account;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, text = ""): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) node.setAttribute(k, v);
  if (text) node.textContent = text;
  return node;
};

async function call<T>(path: string, body: unknown = {}): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? "Something went wrong");
  return json;
}

function draw(note = "", linked = false): void {
  const mark = el("div", { class: "mark", "aria-hidden": "true" });
  const says = el("p", { class: "note", role: "status" }, note);
  const act = (label: string, run: () => Promise<void>, quiet = false): HTMLButtonElement => {
    const button = el("button", { class: quiet ? "quiet" : "go" }, label);
    button.onclick = () => {
      button.disabled = true;
      run().catch((e: Error) => draw(e.name === "NotAllowedError" ? "" : e.message));
    };
    return button;
  };

  if (!account) {
    const name = el("input", { class: "name", placeholder: "Name", autocomplete: "username webauthn", autocapitalize: "none", spellcheck: "false", maxlength: "24", "aria-label": "Name" });
    const create = act("Create account", async () => {
      const options = await call<never>("/account/register/options", { name: name.value });
      const response = await startRegistration({ optionsJSON: options });
      account = (await call<{ account: Account }>("/account/register/verify", { response })).account;
      await arrived();
    });
    const signIn = act("Sign in", async () => {
      const options = await call<never>("/account/login/options");
      const response = await startAuthentication({ optionsJSON: options });
      account = (await call<{ account: Account }>("/account/login/verify", { response })).account;
      await arrived();
    }, true);
    name.onkeydown = (e) => { if (e.key === "Enter") create.click(); };
    root.replaceChildren(mark, el("h1", {}, "Opal"), name, create, signIn, says);
    return;
  }

  const who = el("h1", {}, account.name);
  if (linked) return void root.replaceChildren(mark, who, el("p", { class: "note" }, "Linked. Back to Opal."));
  const out = act("Sign out", async () => { await call("/account/sign-out"); account = null; draw(); }, true);
  const outAll = act("Sign out everywhere", async () => { await call("/account/sign-out", { everywhere: true }); account = null; draw(); }, true);
  if (code) {
    // Saying yes sends the browser back to Egg on this computer, carrying what only Egg can use.
    const link = act("Link Opal on this computer", async () => { location.href = (await call<{ back: string }>("/account/link/approve", { code })).back; });
    return void root.replaceChildren(mark, who, link, out, says);
  }
  root.replaceChildren(mark, who, out, outAll, says);
}

/** Signed in: on to where the visitor was going, if that is on this address. */
async function arrived(): Promise<void> {
  if (next && next.startsWith("/") && !next.startsWith("//")) location.href = next;
  else draw();
}

draw();
