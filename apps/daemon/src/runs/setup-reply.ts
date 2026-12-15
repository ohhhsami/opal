// A short answer can open setup. It can never authorize app use or a payment (E9, E16).
import type { Services } from "../services.ts";
import { skipSetup, waitingSetups } from "./setup-queue.ts";

export function setupReply(s: Services, thread: string, text: string): boolean {
  const words = text.trim().toLowerCase().replace(/[.!?,]+$/u, "").trim();
  const yes = /^(yes|yes please|ok|okay|sure|go ahead|open apps)$/.test(words);
  if (!yes && !/^(no|no thanks|not now|cancel)$/.test(words)) return false;
  const recent = s.stage.dialogue(thread, 8);
  const last = recent.at(-1);
  if (!last || last.who !== "hatchling") return false;
  // A live voice can echo the question once. A new question or user turn breaks the link.
  const guide = last.setupGuide ? last : recent.at(-2);
  if (!guide?.setupGuide || guide.text !== last.text) return false;
  const setup = waitingSetups(s).find(card => card.id === guide.id);
  if (!setup || !["app", "account", "cloud", "retry-access"].includes(setup.target.kind)) return false;
  if (yes) s.egg.stream.emit({ type: "setup.open", id: setup.id, thread });
  else skipSetup(s, setup.id);
  return true;
}
