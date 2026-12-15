import type { AppStatus } from "@egg/schema";

/** Subscribe before a session opens or a local line is requested (E9, E10). */
export function watchVoiceApps(update: (status: AppStatus) => void) {
  const listener = (e: Event) => update((e as CustomEvent<AppStatus>).detail);
  addEventListener("egg:apps", listener);
  return () => removeEventListener("egg:apps", listener);
}
