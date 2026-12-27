import { createRemoteJWKSet, jwtVerify } from "jose";

const origin = "https://pebbly-flux.swastik.workers.dev";
let cached:
  { issuer: string; keys: ReturnType<typeof createRemoteJWKSet> } | undefined;

// Only the integration deployment supplies this issuer. Never use token fields
// or request headers to pick a signing-key endpoint.
function keysFor(issuer: string) {
  if (cached?.issuer === issuer) return cached.keys;
  const url = new URL(issuer);
  if (url.protocol !== "https:" || url.origin !== issuer)
    throw new Error("Invalid Clerk issuer");
  const keys = createRemoteJWKSet(new URL("/.well-known/jwks.json", url), {
    timeoutDuration: 5000,
    cacheMaxAge: 300000,
  });
  cached = { issuer, keys };
  return keys;
}

export async function hasSessionKeys(issuer: string) {
  const keys = keysFor(issuer);
  if (!keys.fresh) await keys.reload();
  return Boolean(
    keys.jwks()?.keys.some((key) => key.kty === "RSA" && key.n && key.e),
  );
}

export async function verifyFluxSession(token: string, issuer: string) {
  const { payload } = await jwtVerify(token, keysFor(issuer), {
    algorithms: ["RS256"],
    issuer,
    requiredClaims: ["sub", "sid", "iat", "exp", "nbf", "azp"],
    clockTolerance: 10,
  });
  if (
    payload.azp !== origin ||
    typeof payload.sub !== "string" ||
    !payload.sub.startsWith("user_") ||
    typeof payload.sid !== "string" ||
    !payload.sid.startsWith("sess_") ||
    payload.sts === "pending"
  )
    return null;
  return payload;
}
