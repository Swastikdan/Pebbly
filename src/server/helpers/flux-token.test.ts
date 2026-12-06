import { describe, expect, it } from "vitest";

import {
  generateDeviceCode,
  generateFluxToken,
  generateUserCode,
  hashFluxToken,
  isFluxToken,
  normalizeUserCode,
} from "./flux-token";

describe("flux-token helpers", () => {
  it("generates prefixed flux tokens and sha-256 hashes", async () => {
    const token = generateFluxToken();
    expect(isFluxToken(token)).toBe(true);
    expect(await hashFluxToken(token)).toHaveLength(64);
  });

  it("formats and normalizes 8-character user linking codes", () => {
    const code = generateUserCode();
    expect(code).toMatch(
      /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/,
    );
    expect(normalizeUserCode(code.toLowerCase().replace("-", ""))).toBe(code);
    expect(normalizeUserCode("ab1-cd23")).toBeNull(); // '1' is excluded
    expect(normalizeUserCode("ab0-cd23")).toBeNull(); // '0' is excluded
    expect(normalizeUserCode("ABCD")).toBeNull();
  });

  it("generates 64-char hex device polling secrets", () => {
    const secret = generateDeviceCode();
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
  });
});
