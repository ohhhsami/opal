// The daemon is the only client. It sends "Authorization: Bearer <EGG_CLOUD_TOKEN>".
const sha256 = async (text: string): Promise<Uint8Array> => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

/** Compares digests, so neither the length nor the place of a mismatch shows in the timing. */
export async function sameSecret(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

export type AuthResult = "ok" | "unauthorized" | "unconfigured";

export async function checkBearer(header: string | null, token: string | undefined): Promise<AuthResult> {
  if (!token) return "unconfigured";
  const match = /^Bearer (.+)$/.exec(header ?? "");
  if (!match) return "unauthorized";
  return (await sameSecret(match[1]!, token)) ? "ok" : "unauthorized";
}
