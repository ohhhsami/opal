import { describe, expect, it } from "vitest";
import { chatgptState } from "../src/chatgpt.ts";

describe("the ChatGPT subscription row", () => {
  const cloud = [{ id: "h_a", name: "Pip", signedIn: true }, { id: "h_b", name: "Moss", signedIn: false }, { id: "h_c", name: "Fen", signedIn: true }];
  it("says where it is signed in, in one line", () => {
    expect(chatgptState({ mac: false, cloud: [] })).toBe("One sign-in for each computer");
    expect(chatgptState({ mac: true, cloud: [] })).toBe("Signed in on this Mac");
    expect(chatgptState({ mac: true, cloud })).toBe("Signed in on this Mac and 2 in the cloud");
    expect(chatgptState({ mac: false, cloud })).toBe("Signed in on 2 in the cloud");
  });
});
