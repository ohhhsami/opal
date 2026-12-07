// A maker's key, as a bullet (plan/48-onboarding.md): the API card has one per maker, split as Settings is, and
// live voice asks for OpenAI's. Each is checked with its maker before it is saved.
import { type FormEvent, useState } from "react";
import { post } from "../api.ts";
import { Bullet } from "./Bullet.tsx";
import type { Checked, StepProps } from "./state.ts";

const MAKERS = { openai: { name: "OpenAI", hint: "sk-" }, anthropic: { name: "Anthropic", hint: "sk-ant-" } } as const;

export function KeyBullet({ maker, keyed, refresh, text, why, open = false }: Pick<StepProps, "refresh"> & {
  maker: keyof typeof MAKERS; keyed: boolean; text: string; why?: string;
  /** The field shows without Add. */
  open?: boolean;
}) {
  const [shown, setShown] = useState(open);
  const [key, setKey] = useState("");
  const [check, setCheck] = useState<{ busy: boolean; why?: string }>({ busy: false });
  const send = (e: FormEvent) => {
    e.preventDefault();
    setCheck({ busy: true });
    void post<Checked>(`/api/onboarding/${maker}`, { key: key.trim() }).then((r) => r, (err: Error): Checked => ({ ok: false, reason: err.message })).then((r) => {
      setCheck({ busy: false, why: r.ok ? undefined : r.reason });
      if (r.ok) { setKey(""); void refresh().catch(() => undefined); }
    });
  };
  const state = keyed ? "done" : check.why ? "failed" : shown ? "active" : "idle";
  return (
    <Bullet glyph="key" state={state} text={text} why={why} note={keyed ? "Saved" : check.why ?? null} action={!keyed && !shown ? "Add" : null} onAction={() => setShown(true)}>
      {!keyed && shown && (
        <form className="onb-form" onSubmit={send}>
          <input className="well" type="password" autoComplete="off" spellCheck={false} placeholder={MAKERS[maker].hint} aria-label={`${MAKERS[maker].name} key`} value={key} onChange={(e) => setKey(e.target.value)} />
          {check.busy ? <span className="onb-busy" aria-label="Working" /> : <button type="submit" className="egg-button" data-tone="accent" disabled={!key.trim()}>Check</button>}
        </form>
      )}
    </Bullet>
  );
}
