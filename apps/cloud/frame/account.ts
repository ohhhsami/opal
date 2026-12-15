// The sign-in page: a passkey, with a name the first time. With ?code= it links Opal on this computer.
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { OPAL_ORIGIN } from "@egg/schema";
import { showAccountOrb } from "./account-orb.ts";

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

function button(label: string, primary = false, type = "button"): HTMLButtonElement {
  return el("button", { class: `account-button account-${primary ? "primary" : "secondary"}`, type }, label);
}

function draw(view: "sign-in" | "register" = "sign-in", focus = false): void {
  const title = el("h1", { id: "account-title", tabindex: "-1" });
  const actions = el("div", { class: "account-actions" });
  const status = el("p", { class: "account-status", role: "status" });
  const context = el("p", { class: "account-context" });
  const busy = (active: boolean) => {
    for (const control of actions.querySelectorAll("button, input")) control.toggleAttribute("disabled", active);
  };
  const perform = async (run: () => Promise<void>) => {
    if (actions.querySelector(":disabled")) return;
    status.textContent = "";
    const focused = document.activeElement;
    busy(true);
    try {
      await run();
    } catch (e) {
      status.textContent = e instanceof Error
        ? e.name === "NotAllowedError" ? "" : e.message
        : "Something went wrong";
    } finally {
      busy(false);
      if (focused instanceof HTMLElement && actions.contains(focused) && document.activeElement === document.body) focused.focus();
    }
  };
  const action = (label: string, run: () => Promise<void>, primary = false) => {
    const control = button(label, primary);
    control.onclick = () => void perform(run);
    actions.append(control);
  };
  let target: HTMLElement = title;

  if (account) {
    title.textContent = code ? "Link this computer" : account.name;
    if (code) {
      context.textContent = `Signed in as ${account.name}`;
      action("Link to Opal", async () => {
        location.href = (await call<{ back: string }>("/account/link/approve", { code })).back;
      }, true);
    }
    action("Sign out", async () => {
      await call("/account/sign-out");
      account = null;
      draw("sign-in", true);
    }, !code);
    if (!code) action("Sign out everywhere", async () => {
      await call("/account/sign-out", { everywhere: true });
      account = null;
      draw("sign-in", true);
    });
  } else if (view === "register") {
    title.textContent = "Create an account";
    const form = el("form", { class: "account-form" });
    const name = el("input", { id: "account-name", class: "account-name", autocomplete: "username", autocapitalize: "none", spellcheck: "false", maxlength: "24", required: "" });
    const back = button("Back to sign in");
    form.append(el("label", { for: name.id }, "Name"), name, button("Create passkey", true, "submit"));
    form.onsubmit = (event) => {
      event.preventDefault();
      void perform(async () => {
        const options = await call<Parameters<typeof startRegistration>[0]["optionsJSON"]>("/account/register/options", { name: name.value });
        const response = await startRegistration({ optionsJSON: options });
        account = (await call<{ account: Account }>("/account/register/verify", { response })).account;
        arrived();
      });
    };
    back.onclick = () => draw("sign-in", true);
    actions.append(form, back);
    target = name;
  } else {
    title.textContent = "Sign in to Opal";
    const signIn = async (suffix = "") => {
      const options = await call<Parameters<typeof startAuthentication>[0]["optionsJSON"]>("/account/login/options" + suffix);
      const response = await startAuthentication({ optionsJSON: options });
      account = (await call<{ account: Account }>("/account/login/verify" + suffix, { response })).account;
      arrived();
    };
    action("Sign in with a passkey", () => signIn(), true);
    if (location.origin === OPAL_ORIGIN) action("Use an earlier passkey", () => signIn("?previous=1"));
    const create = button("Create an account");
    create.onclick = () => draw("register", true);
    actions.append(create);
  }
  root.replaceChildren(title, ...(context.textContent ? [context] : []), actions, status);
  if (focus) target.focus();
}

/** Signed in: on to where the visitor was going, if that is on this address. */
function arrived(): void {
  if (next && next.startsWith("/") && !next.startsWith("//")) location.href = next;
  else draw("sign-in", true);
}

draw();
showAccountOrb();
