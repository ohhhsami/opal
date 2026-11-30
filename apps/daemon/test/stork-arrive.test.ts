// A helper brought in to build a new module arrives even though the collections it will build do not exist yet.
import { emptyDefinition, FIRST_HATCHLING, type Hatchling } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { withoutUnbuilt } from "../src/hatchlings/stork.ts";

describe("a helper for a module not built yet", () => {
  it("keeps only the collections and fields that exist", () => {
    const def = emptyDefinition();
    def.collections.c_weigh = { id: "c_weigh", name: "Weigh-ins", fields: [{ id: "f_kg", name: "Weight", type: "number" }] } as never;
    const h = { ...FIRST_HATCHLING, id: "h_pip", kind: "keeper", scope: { ...FIRST_HATCHLING.scope, read: ["c_classes", "c_weigh", "c_weigh.f_kg", "c_weigh.f_gone", "*"], write: ["c_bookings", "c_weigh"], definition: false } } as Hatchling;
    expect(withoutUnbuilt(h, def).scope).toMatchObject({ read: ["c_weigh", "c_weigh.f_kg", "*"], write: ["c_weigh"] });
  });
});
