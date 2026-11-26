import type { Collection } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { linkedSources } from "../src/render/linked.tsx";

const c = (id: string, fields: Collection["fields"]): Collection => ({ id, name: id, title: "f_name", fields: [{ id: "f_name", name: "Name", type: "text" }, ...fields] });

describe("what a record page lists under a record", () => {
  it("lists each collection that points at it, and not hidden links or links to itself", () => {
    const all = {
      c_trips: c("c_trips", [{ id: "f_next", name: "Next", type: "relation", to: "c_trips" }]),
      c_bookings: c("c_bookings", [{ id: "f_trip", name: "Trip", type: "relation", to: "c_trips" }]),
      c_places: c("c_places", [{ id: "f_trip", name: "Trip", type: "relation", to: "c_trips" }, { id: "f_old", name: "Old", type: "relation", to: "c_trips", hidden: true }]),
      c_meals: c("c_meals", [{ id: "f_place", name: "Place", type: "relation", to: "c_places" }]),
    };
    expect(linkedSources(all, "c_trips").filter((s) => s.dir === "in").map((s) => `${s.collection.id}.${s.field.id}`)).toEqual(["c_bookings.f_trip", "c_places.f_trip"]);
  });

  it("also lists what its own relation fields point to, once", () => {
    const all = {
      c_orders: c("c_orders", [{ id: "f_client", name: "Client", type: "relation", to: "c_clients" }, { id: "f_items", name: "Items", type: "relation", to: "c_products" }]),
      c_clients: c("c_clients", [{ id: "f_orders", name: "Orders", type: "relation", to: "c_orders" }]),
      c_products: c("c_products", []),
    };
    expect(linkedSources(all, "c_orders").map((s) => `${s.dir} ${s.collection.id}.${s.field.id}`)).toEqual(["in c_clients.f_orders", "out c_products.f_items"]);
  });
});
