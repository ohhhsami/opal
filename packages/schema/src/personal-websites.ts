import { siteOf } from "./logins.ts";

/** Browser sign-in shortcuts in Apps and in Opal's setup guides. */
export const PERSONAL_WEBSITES = [
  { app: "gmail", name: "Gmail", site: "mail.google.com", aliases: ["gmail", "google mail", "email"] },
  { app: "googledrive", name: "Google Drive", site: "drive.google.com", aliases: ["gdrive", "files"] },
  { app: "googlecalendar", name: "Google Calendar", site: "calendar.google.com", aliases: ["gcal"] },
  { app: "amazon", name: "Amazon", site: "amazon.com", aliases: ["shopping", "ecommerce", "e-commerce"] },
] as const;

// Mail is a task category. It has no fixed provider in the picker or setup.
export const mailboxName = (name: string) => /^(?:my )?(?:e-?mails?|mail|inbox)$/i.test(name.trim());

/** Recognise a request to inspect a mailbox, including short spoken questions (E1, E9).
 * Keep address, workspace and composition tasks out of the implicit connection path. */
export function mailReadIntent(request: string): boolean {
  const words = request.toLowerCase().trim().replace(/[’‘]/g, "'").replace(/[.!?]+$/, "").replace(/[,\s]+/g, " ")
    .replace(/^i(?:'m| am|'ve| have) (?:already )?(?:signed|logged) in[.!]? /, "")
    .replace(/^(?:(?:hey )?opal )?(?:please )?(?:(?:can|could|would|will) you )?(?:please )?/, "");
  if (words.includes("@") || /\b(?:address(?:es)?|fields?|columns?|contacts?|drafts?|templates?|settings|setup|access|permissions?|connect(?:ion|ed)?|sign[ -]?in|workspace)\b/.test(words)) return false;
  if (/\b(?:send|reply|forward|write|compose|create|delete|archive|outlook|fastmail|hotmail|yahoo|proton(?:mail)?|icloud|exchange|zoho)\b/.test(words)) return false;
  const command = /^(?:check(?: on)?|read|scan|search|find|list|show(?: me)?|open|summari[sz]e|look (?:at|in|through)|what(?:'s| is)(?: new)? in|do i have|did i get|have i got) /.exec(words);
  const target = command ? words.slice(command[0].length) : words.replace(/^(?:what(?:'s| is| are)|(?:get|fetch|pull)(?: me)?) /, "");
  const mail = /^(?:(?:my|the|any) )?((?:(?:latest|last|recent|newest|new|unread|incoming|today's|\d+) )*)(?:e-?mails?|mail|inbox|(?:gmail|google mail)(?: messages?| inbox)?)\b(.*)$/.exec(target);
  if (!mail || (!command && !mail[1])) return false;
  return !mail[2] || /^ (?:now|today|again|please|for me|right now)$/.test(mail[2]) ||
    /^ (?:from|since|about|for|and (?:tell|show|summari[sz]e)) .+/.test(mail[2]);
}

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
