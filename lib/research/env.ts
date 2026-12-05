import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/**
 * Minimal .env loader.
 *
 * The research pipeline runs in three places — the Next.js dev server, a
 * production build on Netlify, and the Netlify background function — and each
 * of them loads environment files differently. Mono loads `.env.local` and
 * `.env` itself so the pipeline behaves identically everywhere.
 */

let loaded = false;

export function loadEnv(): void {
  if (loaded) return;
  loaded = true;

  const root = findRepoRoot();
  const candidates = [".env.local", ".env", "../.env.local", "../.env"];

  for (const relative of candidates) {
    const file = resolve(root, relative);
    // The path is dynamic on purpose — the loader looks for the env file
    // wherever the project root turns out to be — so the bundler is told not
    // to trace it. Tracing it would copy the whole project, and any env file
    // in it, into the deployed output.
    if (!existsSync(/*turbopackIgnore: true*/ file)) continue;
    const raw = readFileSync(/*turbopackIgnore: true*/ file, "utf8");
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
  if (override && existsSync(join(override, "package.json"))) return resolve(override);

  let dir = dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
  for (let i = 0; i < 8; i += 1) {
    if (isProjectRoot(dir)) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return process.cwd();
}

/**
 * The project root is the directory that holds the app and the data.
 *
 * `MONO_DATA_DIR` may point anywhere, in which case the data directory's
 * parent is the root.
 */
function isProjectRoot(dir: string): boolean {
  if (!existsSync(join(dir, "package.json"))) return false;
  return (
    existsSync(join(dir, "app")) ||
    existsSync(join(dir, "data")) ||
    existsSync(join(dir, "seed"))
  );
}
