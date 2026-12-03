// A small HTTP router. No framework: the daemon serves one app on the user's own machine.
import type { IncomingMessage, ServerResponse } from "node:http";

export class HttpError extends Error {
  status: number;
  detail?: unknown;
  constructor(status: number, message: string, detail?: unknown) { super(message); this.status = status; this.detail = detail; }
}

export type Ctx = { req: IncomingMessage; res: ServerResponse; params: Record<string, string>; query: URLSearchParams; body: <T = Record<string, unknown>>() => Promise<T>; raw: () => Promise<Buffer> };
type Handler = (ctx: Ctx) => unknown | Promise<unknown>;
type Route = { method: string; path: string; pattern: RegExp; keys: string[]; handler: Handler };

const MAX_BODY = 32 * 1024 * 1024;

const bad = (res: ServerResponse): true => { res.writeHead(400, { "content-type": "application/json" }).end('{"error":"Bad address"}'); return true; };

export class Router {
  private routes: Route[] = [];

  on(method: string, path: string, handler: Handler): this {
    const keys: string[] = [];
    const pattern = new RegExp("^" + path.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
    this.routes.push({ method, path, pattern, keys, handler });
    return this;
  }
  get(path: string, h: Handler) { return this.on("GET", path, h); }
  post(path: string, h: Handler) { return this.on("POST", path, h); }
  put(path: string, h: Handler) { return this.on("PUT", path, h); }
  delete(path: string, h: Handler) { return this.on("DELETE", path, h); }

  /** Every route, with the code that answers it: how Chief learns what each takes (`runs/app-tool.ts`). */
  list(): { method: string; path: string; code: string }[] {
    return this.routes.map((r) => ({ method: r.method, path: r.path, code: r.handler.toString() }));
  }

  /** Returns false when no route matched, so the caller can serve static files. */
  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    // An address that cannot be read is the asker's mistake, and an answer: never an exception nobody catches.
    let url: URL;
    try { url = new URL(req.url ?? "/", "http://localhost"); } catch { return bad(res); }
    for (const route of this.routes) {
      if (route.method !== req.method) continue;
      const m = route.pattern.exec(url.pathname);
      if (!m) continue;
      const raw = () => new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        let size = 0;
        req.on("data", (c: Buffer) => { size += c.length; if (size > MAX_BODY) { reject(new HttpError(413, "Too large")); req.destroy(); } else chunks.push(c); });
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", reject);
      });
      let params: Record<string, string>;
      try { params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)])); } catch { return bad(res); }
      const ctx: Ctx = {
        req, res, query: url.searchParams, raw, params,
        body: async <T>() => { const text = (await raw()).toString("utf8"); try { return (text ? JSON.parse(text) : {}) as T; } catch { throw new HttpError(400, "Body is not JSON"); } },
      };
      try {
        const out = await route.handler(ctx);
        if (!res.writableEnded && !res.headersSent) {
          res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
          res.end(JSON.stringify(out ?? { ok: true }));
        }
      } catch (e) {
        const status = e instanceof HttpError ? e.status : 500;
        const errors = (e as { errors?: unknown }).errors;
        if (!res.headersSent) res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: (e as Error).message, ...(errors ? { errors } : {}), ...(e instanceof HttpError && e.detail ? { detail: e.detail } : {}) }));
      }
      return true;
    }
    return false;
  }
}
