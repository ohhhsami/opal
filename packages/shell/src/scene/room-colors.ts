export const ROOM_COLORS = {
  // More of the light comes from the key than from the fill, so objects have a lit side and a shaded side.
  light: { room: "#ffffff", floor: "#ffffff", key: 0.52, fill: 0.34, environment: 0.3 },
  dark: { room: "#0b0a16", floor: "#0b0a16", key: 0.22, fill: 0.10, environment: 0.09 },
} as const;
