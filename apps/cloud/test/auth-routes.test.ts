import { CLOUD_ROUTES, hookSig } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { checkBearer, sameSecret } from "../src/auth.ts";
import { matchRoute, safeKey } from "../src/routes.ts";

describe("auth", () => {
  it("accepts only the exact bearer token", async () => {
    expect(await checkBearer("Bearer s3cret-token", "s3cret-token")).toBe("ok");
    expect(await checkBearer("Bearer s3cret-tokeN", "s3cret-token")).toBe("unauthorized");
    expect(await checkBearer("Bearer s3cret", "s3cret-token")).toBe("unauthorized");
    expect(await checkBearer("Bearer ", "s3cret-token")).toBe("unauthorized");
    expect(await checkBearer("s3cret-token", "s3cret-token")).toBe("unauthorized");
    expect(await checkBearer("Basic s3cret-token", "s3cret-token")).toBe("unauthorized");
    expect(await checkBearer(null, "s3cret-token")).toBe("unauthorized");
  });

  it("lets nobody in when the worker has no token set", async () => {
    expect(await checkBearer("Bearer ", "")).toBe("unconfigured");
    expect(await checkBearer("Bearer undefined", undefined)).toBe("unconfigured");
  });

  it("compares secrets of different lengths without throwing", async () => {
    expect(await sameSecret("a", "a")).toBe(true);
    expect(await sameSecret("a", "a".repeat(500))).toBe(false);
  });
});

describe("webhooks", () => {
  it("signs each hatchling's watch apart, and only with the token", async () => {
    const sig = await hookSig("tok-1", "h_health", "w_hook");
    expect(sig).toMatch(/^[0-9a-f]{40}$/);
    expect(await hookSig("tok-1", "h_health", "w_hook")).toBe(sig);
    expect(await hookSig("tok-2", "h_health", "w_hook")).not.toBe(sig);
    expect(await hookSig("tok-1", "h_travel", "w_hook")).not.toBe(sig);
    expect(matchRoute("POST", `/hook/h_health/w_hook/${sig}`)).toEqual({ name: "hook", id: "h_health", params: { id: "h_health", watch: "w_hook", sig } });
  });
});

describe("routes", () => {
  it("matches every route in the contract", () => {
    const fill = (path: string): string => path.split("?")[0]!.replace(":id", "h_prices").replace(":key", "reports/q3.pdf").replace(":approval", "ap_1").replace(":name", "GITHUB");
    for (const [name, spec] of Object.entries(CLOUD_ROUTES)) {
      const [method, path] = spec.split(" ") as [string, string];
      expect(matchRoute(method, fill(path))?.name, spec).toBe(name);
    }
  });

  it("reads the hatchling, the file key and the other parts out of the path", () => {
    expect(matchRoute("GET", "/h/h_prices/files/reports/q3%20final.pdf")).toEqual({ name: "file", id: "h_prices", params: { id: "h_prices", key: "reports/q3 final.pdf" } });
    expect(matchRoute("POST", "/h/h_prices/approvals/ap_1")?.params.approval).toBe("ap_1");
    expect(matchRoute("DELETE", "/h/h_prices")?.name).toBe("remove");
    expect(matchRoute("PUT", "/vault/GITHUB")).toEqual({ name: "vaultPut", id: null, params: { name: "GITHUB" } });
    expect(matchRoute("DELETE", "/vault/GITHUB")?.name).toBe("vaultDelete");
  });

  it("matches nothing else", () => {
    expect(matchRoute("GET", "/h/h_prices/run")).toBeNull();
    expect(matchRoute("POST", "/h/h_prices/model/v1/messages")).toBeNull();
    expect(matchRoute("POST", "/h/h_prices/propose")).toBeNull();
    expect(matchRoute("GET", "/h/not-an-id/state")).toBeNull();
    expect(matchRoute("GET", "/h/h_a%2Fb/state")).toBeNull();
    expect(matchRoute("GET", "/h/h_prices/files/%E0%A4%A")).toBeNull();
    expect(matchRoute("GET", "/admin")).toBeNull();
  });

  it("keeps file keys inside the Library", () => {
    expect(safeKey("reports/q3.pdf")).toBe("reports/q3.pdf");
    for (const key of ["../secret", "a/../../b", "/etc/passwd", "a//b", "a/./b", "", "a\\b", "a\0b"]) expect(safeKey(key), key).toBeNull();
  });
});
