// Opal's page adds and forgets phones here. Closed to private links and to phones themselves (packages/schema links.ts).
// plan/57-phone-app.md.
import { HttpError, type Router } from "../http/router.ts";
import type { Mobile } from "./mobile.ts";

export function mobileRoutes(router: Router, mobile: Mobile): void {
  router.get("/api/phones", async () => mobile.view());
  router.post("/api/phones/pair", async () => {
    try { return await mobile.pair(); } catch (e) { throw new HttpError(409, (e as Error).message); }
  });
  router.post("/api/phones/pair/:n", async ({ params }) => {
    const n = Number(params.n);
    if (!Number.isInteger(n) || n < 10 || n > 99) throw new HttpError(400, "A number from 10 to 99");
    return { added: await mobile.press(n), ...(await mobile.view()) };
  });
  router.delete("/api/phones/:id", async ({ params }) => {
    if (!mobile.forget(params.id ?? "")) throw new HttpError(404, "No such phone");
    return mobile.view();
  });
}
