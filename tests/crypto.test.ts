import { describe, expect, it } from "vitest";
import {
  generateRandomToken,
  hashPasswordPbkdf2,
  timingSafeEqualString,
  verifyPasswordPbkdf2,
} from "../src/worker/security/crypto";

describe("Web Crypto security helpers", () => {
  it("generates 32-char hex tokens and compares in constant time", async () => {
    const t1 = generateRandomToken(16);
    const t2 = generateRandomToken(16);
    expect(t1).toMatch(/^[0-9a-f]{32}$/);
    expect(t1).not.toBe(t2);
    expect(await timingSafeEqualString(t1, t1)).toBe(true);
    expect(await timingSafeEqualString(t1, t2)).toBe(false);
    expect(await timingSafeEqualString("short", "much-longer-string")).toBe(false);
  });

  it("hashes and verifies PBKDF2 passwords", async () => {
    const hash = await hashPasswordPbkdf2("secret-pass", 1000);
    expect(await verifyPasswordPbkdf2("secret-pass", hash)).toBe(true);
    expect(await verifyPasswordPbkdf2("wrong-pass", hash)).toBe(false);
  });
});
