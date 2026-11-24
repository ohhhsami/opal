// The URL flag that swaps the camera for the fake-hand driver: `?hands=fake`.

export type HandsDriver = "camera" | "fake";

export function handsDriverFromUrl(search?: string): HandsDriver {
  const query = search ?? (typeof location === "undefined" ? "" : location.search);
  return new URLSearchParams(query).get("hands") === "fake" ? "fake" : "camera";
}
