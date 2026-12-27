import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

import { hasSessionKeys, verifyFluxSession } from "./flux-session.server";

const origin = "https://pebbly-flux.swastik.workers.dev";
const issuer = "https://test.clerk.accounts.dev";
let key: CryptoKey;

beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  key = privateKey;
  const jwk = await exportJWK(publicKey);
  vi.stubGlobal("fetch", async (url: string) => {
    expect(String(url)).toBe(`${issuer}/.well-known/jwks.json`);
    return Response.json({ keys: [{ ...jwk, kid: "test", alg: "RS256" }] });
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
});

async function sign(overrides = {}, signer = key) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: issuer,
    azp: origin,
    sub: "user_test",
    sid: "sess_test",
    iat: now,
    nbf: now,
    exp: now + 60,
    ...overrides,
  })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .sign(signer);
}

it("loads the configured instance keys and accepts a signed session", async () => {
  expect(await hasSessionKeys(issuer)).toBe(true);
  expect((await verifyFluxSession(await sign(), issuer))?.sub).toBe(
    "user_test",
  );
});

it("rejects other origins, pending sessions and non-session tokens", async () => {
  for (const claims of [
    { azp: "https://other.example" },
    { sts: "pending" },
    { sid: "other" },
  ]) {
    expect(await verifyFluxSession(await sign(claims), issuer)).toBeNull();
  }
});

it("rejects expired sessions, different issuers and unknown signing keys", async () => {
  const other = await generateKeyPair("RS256");
  for (const token of [
    await sign({ exp: 1 }),
    await sign({ iss: "https://other.example" }),
    await sign({}, other.privateKey),
  ]) {
    await expect(verifyFluxSession(token, issuer)).rejects.toThrow();
  }
});
