const TOKEN_PREFIX = "flux_";
export const TRACKING_PREFIX = "flux_tracking_";
const TOKEN_BYTES = 32;
const DEVICE_CODE_BYTES = 32;
const USER_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const FLUX_LINK_TTL_MS = 10 * 60_000;

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

/** A one-time plaintext token; only its SHA-256 hash is stored. */
export function generateFluxToken(): string {
  return `${TRACKING_PREFIX}${hex(crypto.getRandomValues(new Uint8Array(TOKEN_BYTES)))}`;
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

/** High-entropy polling secret held only by the requesting TV/mobile app. */
export function generateDeviceCode(): string {
  return hex(crypto.getRandomValues(new Uint8Array(DEVICE_CODE_BYTES)));
}

/** Human-friendly 8-character linking code formatted `XXXX-XXXX`. */
export function generateUserCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let chars = "";
  for (let i = 0; i < 8; i += 1) {
    chars += USER_CODE_ALPHABET[(bytes[i] ?? 0) % USER_CODE_ALPHABET.length];
  }
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/** Validates and normalizes user-entered or query-param linking codes. */
export function normalizeUserCode(raw: string): string | null {
  const cleaned = raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (cleaned.length !== 8) return null;
  for (const ch of cleaned) {
    if (!USER_CODE_ALPHABET.includes(ch)) return null;
  }
  return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
}
