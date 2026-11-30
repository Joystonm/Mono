import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { NextConfig } from "next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev overlay badge sits over the sidebar footer in every screenshot
  // and screen recording; it has no place in a demo of the product.
  devIndicators: false,
};

/**
 * The dashboard hosts the eve agent: `next dev apps/web` boots the web app
 * and the agent together, and `eveRoot` points at the Mono agent project.
 *
 * `eveRoot` is resolved against the working directory, which changes
 * depending on where the command is started from — so instead of guessing a
 * relative path, we walk upwards from this file until we find the directory
 * that holds `agent/`.
 */
function findEveRoot(start: string): string {
  let current = resolve(start);
  for (let depth = 0; depth < 8; depth++) {
    if (existsSync(join(current, "agent", "agent.ts"))) return current;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return resolve(start, "..", "..");
}

const configDir = typeof __dirname !== "undefined" ? __dirname : process.cwd();

export default withEve(nextConfig, { eveRoot: findEveRoot(configDir) });
