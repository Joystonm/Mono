import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/**
 * Minimal .env loader.
 *
 * The eve agent can be started by the Next.js dev server, by `eve dev`, or on
 * Vercel — each of those loads environment files differently. Mono loads
 * `.env.local` / `.env` itself so the agent behaves identically everywhere.
 */

let loaded = false;

export function loadEnv(): void {
  if (loaded) return;
  loaded = true;

  const root = findRepoRoot();
  const candidates = [".env.local", ".env", "../.env.local", "../.env"];

  for (const relative of candidates) {
    const file = resolve(root, relative);
    if (!existsSync(file)) continue;
    const raw = readFileSync(file, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      if (!key || key in process.env) continue;
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  }
}

/** Walks up from this file until it finds the Mono project root. */
export function findRepoRoot(): string {
  const override = process.env.MONO_ROOT;
  if (override && existsSync(join(override, "agent"))) return resolve(override);

  let dir = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(dir, "agent")) && existsSync(join(dir, "package.json"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}
