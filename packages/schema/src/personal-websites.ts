import { siteOf } from "./logins.ts";

/** Browser sign-in shortcuts in Apps and in Opal's setup guides. */
export const PERSONAL_WEBSITES = [
  { app: "gmail", name: "Gmail", site: "mail.google.com", aliases: ["gmail", "google mail", "email"] },
  { app: "googledrive", name: "Google Drive", site: "drive.google.com", aliases: ["gdrive", "files"] },
  { app: "googlecalendar", name: "Google Calendar", site: "calendar.google.com", aliases: ["gcal"] },
  { app: "amazon", name: "Amazon", site: "amazon.com", aliases: ["shopping", "ecommerce", "e-commerce"] },
] as const;

/** Exact Google services only. Opening the same account slot on the Mac and in
 * the helper's browser avoids a chooser picking a different account (E9). */
export function googleAppPath(site: string): string | undefined {
  switch (site) {
    case "mail.google.com": return "/mail/u/0/";
    case "drive.google.com": return "/drive/u/0/my-drive";
    case "calendar.google.com": return "/calendar/u/0/r";
  }
}

/** Match an app name, provider slug or website without confusing a search substring with a connection. */
export function personalWebsite(name: string) {
  const key = name.toLowerCase().replace(/[\s_-]/gu, "");
  const site = siteOf(name);
  return PERSONAL_WEBSITES.find(app => app.app === key || app.site === site
    || (app.app === "gmail" && key === "googlemail") || (app.app === "googledrive" && key === "gdrive")
    || (app.app === "googlecalendar" && (key === "calendar" || key === "gcal")));
}
