// Opal's four colours (its own, violet, blue, pink) for each accent the owner can pick (views/LookFields.tsx). Setup's
// scene and its signs are drawn in them, so picking a colour on the name step turns the orb with it.
import type { Looks } from "../views/LookFields.tsx";

export const PALETTES: Record<Looks["accent"], readonly [string, string, string, string]> = {
  blue: ["#4a5cf0", "#a34af0", "#4ab8f0", "#f04ac4"],
  violet: ["#8b4af0", "#d84ae6", "#5a6cf0", "#f04a8e"],
  green: ["#2fb565", "#2fb8b0", "#a6d63c", "#4aa8f0"],
  amber: ["#e8901c", "#f0583c", "#f0c83c", "#f04a8a"],
  red: ["#e84250", "#f04aa6", "#f08a3c", "#a34af0"],
  // Ink is a white pearl with a little of each colour in it, never grey: the scene is night, so ink at night is light.
  ink: ["#f2f0fa", "#b9a8f5", "#bfe3f7", "#f5c9e4"],
};
