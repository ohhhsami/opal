// The wallet's form (plan/44-wallet.md): the number grouped as printed, the expiry's slash, errors once there is enough.
import { expect, it } from "vitest";
import { amount, currencies, expiryError, formatExpiry, formatNumber, numberError, shape, symbol } from "../src/views/card-input.ts";

it("groups the number as the brand prints it", () => {
  expect(formatNumber("4242424242424242")).toBe("4242 4242 4242 4242");
  expect(formatNumber("378282246310005")).toBe("3782 822463 10005");
  expect(formatNumber("4242-42x")).toBe("4242 42");
  expect(shape("3782").cvc).toBe(4);
  expect(shape("4242").cvc).toBe(3);
});

it("adds the expiry's slash, and lets it be deleted", () => {
  expect(formatExpiry("4", "")).toBe("04/");
  expect(formatExpiry("12", "1")).toBe("12/");
  expect(formatExpiry("12", "12/")).toBe("12");
  expect(formatExpiry("12/3", "12/")).toBe("12/3");
  expect(formatExpiry("1230", "")).toBe("12/30");
  expect(formatExpiry("731", "")).toBe("07/31");
});

it("says what is wrong only once there is enough to say", () => {
  expect(numberError("4242 4242", false)).toBeNull();
  expect(numberError("4242 4242", true)).toBe("Check the number");
  expect(numberError("4242 4242 4242 4241", false)).toBe("Check the number");
  expect(numberError("4242 4242 4242 4242", false)).toBeNull();
  const now = new Date("2026-12-06T10:00:00Z");
  expect(expiryError("11/26", false, now)).toBe("Expired");
  expect(expiryError("12/26", false, now)).toBeNull();
  expect(expiryError("13/30", false, now)).toBe("MM/YY");
  expect(expiryError("1", false, now)).toBeNull();
  expect(expiryError("1", true, now)).toBe("MM/YY");
});

it("takes money with a comma or a point, and names every currency", () => {
  expect(amount("12,5")).toBe("12.5");
  expect(amount("12.345")).toBe("12.34");
  expect(amount("1a0")).toBe("10");
  const list = currencies(["CHF", "EUR"]);
  expect(list.slice(0, 2).map((c) => c.code)).toEqual(["CHF", "EUR"]);
  expect(list.length).toBeGreaterThan(100);
  expect(symbol("EUR")).toBe("€");
});
