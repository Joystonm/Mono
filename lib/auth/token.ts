/**
 * The cryptography of a session token.
 *
 * A session is a signed token in an httpOnly cookie: `<payload>.<signature>`,
 * where the payload says who the session belongs to and when it expires, and
 * the signature is an HMAC over the payload. The server can therefore read
 * the session without trusting the browser.
 *
 * This half of it is Web Crypto and nothing else — no filesystem, no Node
 * APIs — so the request gate, which runs on the Edge runtime, can check a
 * session as well as the Node runtime that signs it.
 */

/** How long a session lasts. */
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** The signature of a payload, under a secret. */
export async function signPayload(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return toBase64Url(new Uint8Array(signature));
}

/** Compares two strings without giving away the first difference. */
function sameBytes(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

/**
 * The account a token belongs to, or null when it cannot be trusted.
 *
 * A token with no secret to check it against is not trusted either: an
 * unverifiable session is treated as no session. That is the safe answer on
 * the Edge runtime, where the signing key may live in the filesystem and so
 * cannot be reached.
 */
export async function verifyToken(token: string, secret: string | null): Promise<string | null> {
  if (!secret) return null;

  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  if (!sameBytes(signature, await signPayload(payload, secret))) return null;

  try {
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(payload))) as {
      sub?: string;
      exp?: number;
    };
    if (!decoded.sub || typeof decoded.exp !== "number") return null;
    if (decoded.exp * 1000 < Date.now()) return null;
    return decoded.sub;
  } catch {
    return null;
  }
}
