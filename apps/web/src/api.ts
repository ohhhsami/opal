// The page talks to the daemon and nothing else. It never holds a provider key.
export class ApiError extends Error {
  errors?: { message: string; file?: string; rule?: string }[];
  status: number;
  constructor(status: number, message: string, errors?: ApiError["errors"]) { super(message); this.status = status; this.errors = errors; }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  // The daemon not there at all is said as such, not as the browser's "Failed to fetch".
  const res = await fetch(path, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) })
    .catch(() => { throw new ApiError(0, "Opal is not answering. Is it still running?"); });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json.errors?.[0]?.message ?? json.error ?? (res.status >= 500 ? "Opal hit a problem. Try again" : "That did not work"), json.errors);
  return json as T;
}

export const get = <T>(path: string) => call<T>("GET", path);
export const post = <T = { ok: true }>(path: string, body: unknown = {}) => call<T>("POST", path, body);
export const del = <T = { ok: true }>(path: string) => call<T>("DELETE", path);
export const put = <T = { ok: true }>(path: string, body: unknown = {}) => call<T>("PUT", path, body);

export async function upload(file: File, location?: { folder: string; workspace: string; appearance?: string; ref?: string; x?: string; y?: string }): Promise<{ id: string; name: string; mime: string; size: number }> {
  const query = location ? "?" + new URLSearchParams(location) : "";
  const res = await fetch("/api/files" + query, { method: "POST", headers: { "content-type": file.type || "application/octet-stream", "x-file-name": encodeURIComponent(file.name) }, body: file });
  if (!res.ok) throw new ApiError(res.status, "Upload failed");
  return res.json();
}
