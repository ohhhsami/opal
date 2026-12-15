// Opal account linking is one optional connection, beside apps, chat and payments.
import type { Account } from "@egg/schema";
import { useEffect, useState } from "react";
import { get, post } from "../api.ts";
import { Bullet } from "./Bullet.tsx";
import type { GlyphName } from "./glyphs.ts";

type Cloud = { network: string | null; account: Account | null };

export function AccountBullet({ onChange, ...words }: {
  glyph: GlyphName; text: string; why: string; onChange: (connected: boolean) => void;
}) {
  const [cloud, setCloud] = useState<Cloud | null>(null);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    const check = () => void get<Cloud>("/api/account").then((next) => {
      if (!live) return;
      setCloud(next);
      setError("");
      onChange(!!next.account);
      if (next.account) { setWaiting(false); setUrl(null); }
    }, (e: Error) => { if (live) setError(e.message); });
    check();
    const timer = waiting || !cloud?.account ? setInterval(check, 1500) : null;
    addEventListener("focus", check);
    return () => { live = false; if (timer) clearInterval(timer); removeEventListener("focus", check); };
  }, [waiting, attempt, onChange, cloud?.account?.id]);

  const signIn = async () => {
    const tab = window.open("about:blank", "_blank");
    setError("");
    setWaiting(true);
    try {
      const result = await post<{ url: string }>("/api/account/sign-in");
      setUrl(result.url);
      if (tab && !tab.closed) { tab.opener = null; tab.location.href = result.url; }
    } catch (e) {
      tab?.close();
      setWaiting(false);
      setError((e as Error).message);
    }
  };

  const connected = !!cloud?.account;
  return <Bullet {...words} state={connected ? "done" : error || cloud && !cloud.network ? "failed" : "active"}
    busy={!cloud && !error} note={error || (waiting ? "Finish signing in in your browser." : connected ? cloud.account!.name : cloud && !cloud.network ? "Opal’s cloud is unavailable." : null)}
    action={connected ? null : waiting ? "Start again" : error || !cloud?.network ? "Try again" : "Sign in"}
    onAction={() => {
      if (waiting) { setWaiting(false); setUrl(null); }
      else if (error || !cloud?.network) setAttempt((n) => n + 1);
      else void signIn();
    }}>
    {waiting && url && <a href={url} target="_blank" rel="noreferrer">Open sign-in</a>}
  </Bullet>;
}
