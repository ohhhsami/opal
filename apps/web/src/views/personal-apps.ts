import { PERSONAL_WEBSITES, personalWebsite } from "@egg/schema";

const MARKS = {
  gmail: { icon: "mail", tone: "red" },
  googledrive: { icon: "folder", tone: "blue" },
  googlecalendar: { icon: "calendar", tone: "green" },
  amazon: { icon: "shopping-cart", tone: "amber" },
} as const;

export const PERSONAL_APPS = PERSONAL_WEBSITES.map((app) => ({ ...app, ...MARKS[app.app] }));

export type PersonalApp = (typeof PERSONAL_APPS)[number];

export function matchesPersonal(app: PersonalApp, words: string): boolean {
  return [app.name.toLowerCase(), app.site, app.app, ...app.aliases].some((value) => value.includes(words));
}

/** The same app can have a browser session, a direct connection, or both. */
export function personalConnection<T extends { id: string; again: boolean }>(app: PersonalApp, items: T[]) {
  return items.find(i => i.id === app.site) ?? items.find(i => !i.again && personalWebsite(i.id)?.app === app.app);
}
