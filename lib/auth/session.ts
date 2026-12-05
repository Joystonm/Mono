import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "../mono/store";
import { SESSION_COOKIE } from "./cookie";
import {
  SESSION_TTL_SECONDS,
  signPayload,
  toBase64Url,
  verifyToken,
} from "./token";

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
 * The cryptography itself is in `token.ts`, which is free of the filesystem
 * so that the request gate can verify a session on the Edge runtime too.
 */

export { SESSION_COOKIE };
export { SESSION_TTL_SECONDS };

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
  return `${payload}.${await signPayload(payload, secret())}`;
}

/** The account a token belongs to, or null if it is not trustworthy. */
export async function readToken(token: string): Promise<string | null> {
  return verifyToken(token, secret());
}
