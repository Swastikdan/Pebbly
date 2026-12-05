const TOKEN_PREFIX = "flux_";
const TOKEN_BYTES = 32;

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

/** A one-time plaintext token; only its SHA-256 hash is stored. */
export function generateFluxToken(): string {
  return `${TOKEN_PREFIX}${hex(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)))}`;
}

export function isFluxToken(value: string): boolean {
  return value.startsWith(TOKEN_PREFIX) && value.length > TOKEN_PREFIX.length;
}

export async function hashFluxToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return hex(new Uint8Array(digest));
}
