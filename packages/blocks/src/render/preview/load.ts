// A file's bytes and what it is, read once per file and shared by every preview of it.
import { useEffect, useState } from "react";

export type About = { id: string; name: string; mime: string; size: number };

const abouts = new Map<string, Promise<About>>();

export function aboutFile(url: string): Promise<About> {
  let p = abouts.get(url);
  if (!p) {
    p = fetch(`${url}/about`).then((r) => (r.ok ? r.json() as Promise<About> : Promise.reject(new Error("No such file"))));
    p.catch(() => abouts.delete(url));
    abouts.set(url, p);
  }
  return p;
}

/** The result of `load`, or the error it gave. Loaded again when `key` changes. */
export function useLoaded<T>(key: string, load: () => Promise<T>): { value?: T; error?: string } {
  const [state, setState] = useState<{ key: string; value?: T; error?: string }>({ key: "" });
  useEffect(() => {
    let live = true;
    load().then((value) => { if (live) setState({ key, value }); }, (e: unknown) => { if (live) setState({ key, error: e instanceof Error ? e.message : "Could not open" }); });
    return () => { live = false; };
  }, [key]);
  return state.key === key ? state : {};
}

export const bytesOf = (url: string) => fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("Could not open"))));
export const textOf = (url: string) => fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error("Could not open"))));

export const sizeText = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
