// A guest's name: the one they chose, kept in this browser, else one made by chance for this visit. It goes in the
// socket's address, so a guest arrives under it, and the card that asks for a name shows the same one.
import { guestName, tidy, WORLD_TALK } from "@egg/schema/world";

const KEY = "egg-world-guest-name";
const made = guestName();

/** The name the guest chose before, or empty. */
export function chosenName(): string {
  try { return tidy(localStorage.getItem(KEY), WORLD_TALK.nameMax); } catch { return ""; }
}
/** What a guest is called now: theirs, else the one made for this visit. */
export const nameNow = (): string => chosenName() || made;
export function keepName(name: string): void {
  try { localStorage.setItem(KEY, name); } catch { /* kept for this visit only */ }
}
