// Where the owner's ChatGPT subscription is signed in. Unlike Claude's, it has no token that serves every
// computer: it is one sign-in on this Mac, and one on each cloud hatchling's machine (plan/28-cloud-sign-in.md).
export type ChatgptWhere = { mac: boolean; cloud: { id: string; name: string; signedIn: boolean | null }[] };

/** The row's one line. */
export function chatgptState(where: ChatgptWhere): string {
  const cloud = where.cloud.filter((h) => h.signedIn).length;
  if (where.mac) return cloud ? `Signed in on this Mac and ${cloud} in the cloud` : "Signed in on this Mac";
  return cloud ? `Signed in on ${cloud} in the cloud` : "One sign-in for each computer";
}
