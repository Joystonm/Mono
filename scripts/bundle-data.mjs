/**
 * Bundles the research that ships with the repository.
 *
 * A deployment has no writable filesystem, so the sample companies and the
 * committed research cannot be read from `seed/` and `data/` at runtime —
 * they have to be part of the build. This script folds both directories into
 * one JSON file that the app imports, so a deployed site opens on a populated
 * dashboard instead of an empty one.
 *
 *   node scripts/bundle-data.mjs
 */

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function readFolder(folder) {
  const directory = join(root, folder);
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readJson(join(directory, file)));
}

/** A record from `seed/` is a sample, and is labelled as one everywhere. */
function asSample(record) {
  return { ...record, sample: true };
}

const companies = [
  ...readFolder("data/companies"),
  ...readFolder("seed/companies").map(asSample),
];

const runs = [
  ...readFolder("data/runs"),
  ...readFolder("seed/runs").map(asSample),
];

const target = join(root, "apps", "web", "lib", "mono", "bundled.json");
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, `${JSON.stringify({ companies, runs }, null, 2)}\n`, "utf8");

console.log(
  `[mono] bundled ${companies.length} companies and ${runs.length} runs into ${target}`,
);
