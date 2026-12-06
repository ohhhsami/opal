// Step three of setup: what Opal is connected to, if anything (plan/48-onboarding.md). A cloud of the owner's own
// comes first, since chat apps and other apps reach Opal through it. The rows that connect them are the ones
// in Settings. The workspace is made here, unasked, because connections belong to one. All of it can be skipped.
import { useEffect, useState } from "react";
import { get, post } from "../api.ts";
import type { Status } from "../App.tsx";
import { toast } from "../state.ts";
import { connect } from "../sync.ts";
import { Apps } from "../views/Apps.tsx";
import { Channels } from "../views/Channels.tsx";
import { Bullet } from "./Bullet.tsx";
import type { StepProps } from "./state.ts";

type Linked = { chat: boolean; apps: boolean };

export function StepLinks({ status, onStatus, report }: StepProps) {
  const [home, setHome] = useState(!!status.egg);
  const [open, setOpen] = useState<"chat" | "apps" | null>(null);
  const [linked, setLinked] = useState<Linked>({ chat: false, apps: false });
  const cloud = status.keys.cloud;
  const setup = status.cloudSetup ?? { status: "idle", step: "", detail: "" };
  const running = setup.status === "running";

  useEffect(() => {
    if (home) return;
    void post<Status>("/api/onboarding/workspace").then(async (s) => { await connect(); onStatus(s); setHome(true); }, (e: Error) => toast(e.message));
  }, [home, onStatus]);

  // The cloud sets itself up on the daemon; how it is going is asked for until it ends.
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void get<Status>("/api/status").then(onStatus, () => undefined), 1500);
    return () => clearInterval(t);
  }, [running, onStatus]);

  // What is paired and signed in to is looked for while there is a cloud to hold it.
  useEffect(() => {
    if (!cloud || !home) return;
    const look = () => void Promise.all([
      get<{ channels: { paired: boolean }[] }>("/api/channels").then((r) => r.channels.some((c) => c.paired), () => false),
      get<{ sources: { connected: boolean }[] }>("/api/sources").then((r) => r.sources.some((s) => s.connected), () => false),
    ]).then(([chat, apps]) => setLinked({ chat, apps }));
    look();
    const t = setInterval(look, 3000);
    return () => clearInterval(t);
  }, [cloud, home]);

  const count = (cloud ? 1 : 0) + (linked.chat ? 1 : 0) + (linked.apps ? 1 : 0);
  useEffect(() => report(count / 3), [count, report]);

  const row = (what: "chat" | "apps") => ({
    note: cloud ? null : "Needs the cloud",
    action: !cloud || !home ? null : open === what ? "Close" : linked[what] ? "Change" : "Open",
    onAction: () => setOpen(open === what ? null : what),
  });
  return (
    <ul className="onb-bullets">
      <Bullet glyph="cloud" state={cloud ? "done" : setup.status === "failed" ? "failed" : "active"} text="Give Opal a cloud on Cloudflare." busy={running}
        note={running ? setup.step || "Starting" : setup.status === "failed" ? setup.detail || "It did not work" : null}
        action={cloud || !home ? null : setup.status === "failed" ? "Try again" : "Set up"}
        onAction={() => void post<Status>("/api/cloud/setup").then(onStatus, (e: Error) => toast(e.message))} />
      <Bullet glyph="chat" state={linked.chat ? "done" : cloud ? "active" : "idle"} text="Pair a chat app." {...row("chat")}>
        {open === "chat" && <div className="onb-links"><Channels /></div>}
      </Bullet>
      <Bullet glyph="apps" state={linked.apps ? "done" : cloud ? "active" : "idle"} text="Connect your apps." {...row("apps")}>
        {open === "apps" && <div className="onb-links"><Apps /></div>}
      </Bullet>
    </ul>
  );
}
