// The fixed icon set. A hatchling picks an icon by name; it never generates one.
// The names are Egg's own and are stored in eggs. Each draws a Fluent UI System Icon: see scripts/fluent-names.ts.
export const ICONS = [
  "home", "box", "package", "users", "user", "calendar", "clock", "file-text", "folder", "receipt", "wallet",
  "credit-card", "banknote", "briefcase", "building", "chart-bar", "chart-line", "chart-pie", "star", "heart",
  "flag", "tag", "bookmark", "book", "notebook", "pen", "list", "list-checks", "check-circle", "target", "trophy",
  "rocket", "lightbulb", "search", "globe", "map-pin", "plane", "car", "truck", "shopping-cart", "store", "utensils",
  "coffee", "dumbbell", "activity", "pill", "leaf", "sun", "moon", "cloud", "camera", "image", "music", "film",
  "gamepad", "code", "terminal", "database", "server", "mail", "phone", "message-circle", "bell", "settings", "wrench",
  "hammer", "key", "lock", "shield", "graduation-cap", "school", "baby", "paw-print", "gift", "sparkles", "bot", "egg", "bird",
] as const;
export type IconName = (typeof ICONS)[number];
