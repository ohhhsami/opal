import { useEffect, useState } from "react";
import { get } from "./api.ts";

let named: Promise<string | null> | null = null;
/** The owner gave a name in setup: it is asked for again. */
export const forgetOwnerName = (): void => { named = null; };
export function useOwnerName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    named ??= get<{ name: string | null }>("/api/you").then((r) => r.name).catch(() => null);
    void named.then(setName);
  }, []);
  return name;
}
