import { useEffect, useState } from "react";
import { get } from "./api.ts";

let named: Promise<string | null> | null = null;
export function useOwnerName(): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    named ??= get<{ name: string | null }>("/api/you").then((r) => r.name).catch(() => null);
    void named.then(setName);
  }, []);
  return name;
}
