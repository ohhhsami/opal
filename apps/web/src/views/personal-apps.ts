import { PERSONAL_WEBSITES } from "@egg/schema";

const MARKS = {
  gmail: { icon: "mail", tone: "red" },
  googledrive: { icon: "folder", tone: "blue" },
  googlecalendar: { icon: "calendar", tone: "violet" },
  amazon: { icon: "shopping-cart", tone: "amber" },
} as const;

export const PERSONAL_APPS = PERSONAL_WEBSITES.map((app) => ({ ...app, ...MARKS[app.app] }));

export type PersonalApp = (typeof PERSONAL_APPS)[number];

export function matchesPersonal(app: PersonalApp, words: string): boolean {
  return [app.name.toLowerCase(), app.site, app.app, ...app.aliases].some((value) => value.includes(words));
}
