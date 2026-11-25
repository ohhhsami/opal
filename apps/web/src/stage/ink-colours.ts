// The colour each ink is drawn in. Tones follow the theme, so a line reads in light and dark alike.
import type { InkColour } from "@egg/schema";

export const INK_VAR: Record<InkColour, string> = {
  ink: "var(--egg-ink)", red: "var(--egg-tone-red)", orange: "oklch(0.68 0.17 50)", amber: "var(--egg-tone-amber)", yellow: "oklch(0.83 0.16 96)",
  green: "var(--egg-tone-green)", teal: "oklch(0.62 0.11 195)", blue: "var(--egg-tone-blue)", violet: "var(--egg-tone-violet)", pink: "oklch(0.66 0.2 350)",
};
