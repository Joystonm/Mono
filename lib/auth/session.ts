import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "@/lib/mono/store";
import { SESSION_COOKIE } from "./cookie";

/**
 * Sessions for a local workspace.
 *
 * A session is a signed token in an httpOnly cookie: `<payload>.<signature>`,
 * where the payload says who the session belongs to and when it expires, and
 * the signature is an HMAC over the payload. The server can therefore read
 * the session without trusting the browser — the browser cannot change who it
 * is without invalidating the signature.
 *
 * The signing key lives beside the research in `data/.session-secret`, so a
 * restart does not sign everybody out. `MONO_SESSION_SECRET` overrides it for
 * a deployment that keeps its state somewhere else.
 *
 * The cryptography is Web Crypto rather than `node:crypto` so that the same
 * module can be used from the edge and from the Node runtime.
 */

export { SESSION_COOKIE };

/** How long a session lasts. */
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

/**
 * The signing key, held in memory when the host cannot keep one on disk.
 *
 * A deployment has a read-only filesystem, so the secret cannot be written
 * next to the research. It is then kept for the life of the instance, which
 * means sessions do not survive a restart and do not travel between
 * instances — set `MONO_SESSION_SECRET` on a deployment to avoid that.
 */
let memorySecret: string | null = null;

function secret(): string {
  const fromEnv = process.env.MONO_SESSION_SECRET?.trim();
  if (fromEnv) return fromEnv;

  const path = join(dataDir(), ".session-secret");

  try {
    if (existsSync(path)) {
      const value = readFileSync(path, "utf8").trim();
      if (value) return value;
    }
  } catch {
    // Fall through: the secret is generated below.
  }

  const value = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));

  try {
    mkdirSync(dataDir(), { recursive: true });
    writeFileSync(path, value, { encoding: "utf8", mode: 0o600 });
  } catch {
    if (!memorySecret) {
      console.warn(
        "[mono] no writable session secret — set MONO_SESSION_SECRET so sessions survive a restart",
      );
    }
    memorySecret ??= value;
  }

  return memorySecret ?? value;
}

async function sign(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret()),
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
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

/** A signed session token for an account. */
export async function createToken(userId: string): Promise<string> {
  const payload = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        sub: userId,
        exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
      }),
    ),
  );
  return `${payload}.${await sign(payload)}`;
}

/** The account id a token belongs to, or null if it is not trustworthy. */
export async function readToken(token: string): Promise<string | null> {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  if (!sameBytes(signature, await sign(payload))) return null;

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
