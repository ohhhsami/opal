// The colour each ink is drawn in. Tones follow the theme, so a line reads in light and dark alike.
import type { InkColour } from "@egg/schema";

export const INK_VAR: Record<InkColour, string> = { ink: "var(--egg-ink)", blue: "var(--egg-tone-blue)", red: "var(--egg-tone-red)", green: "var(--egg-tone-green)", amber: "var(--egg-tone-amber)", violet: "var(--egg-tone-violet)" };
