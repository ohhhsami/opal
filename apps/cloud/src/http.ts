// Small response helpers shared by the worker and its objects.
export const json = (body: unknown, status = 200): Response => Response.json(body, { status });

export const fail = (status: number, error: string, detail?: unknown): Response => Response.json({ error, ...(detail === undefined ? {} : { detail }) }, { status });

/** Reads a JSON body of bounded size. Returns undefined when it is missing, too large or not JSON. */
export async function readJson(request: Request, maxBytes = 32 * 1024 * 1024): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > maxBytes) return undefined;
  try {
    const text = await request.text();
    return text.length > maxBytes || text === "" ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

export const sse = (data: unknown): Uint8Array => new TextEncoder().encode(`data: ${JSON.stringify(data)}\n\n`);

export const errorText = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause)).slice(0, 300);

/** Reads a body of bounded size as text. Empty when it is missing or too large. */
export async function readText(request: Request, maxBytes: number): Promise<string> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) return "";
  const text = await request.text().catch(() => "");
  return text.length > maxBytes ? "" : text;
}
