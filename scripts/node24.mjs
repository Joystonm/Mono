#!/usr/bin/env node
/**
 * Runs a command under a Node that eve will accept.
 *
 * eve requires Node >= 24. A machine's default node is often older than
 * that, and then `npm run dev` dies with a version complaint that has
 * nothing to do with Mono. The npm scripts go through this launcher
 * instead: it finds a Node 24 on the machine, says which one it picked,
 * and runs the command with it.
 *
 * The command is a package with a bin — `next`, `eve` — and its bin script
 * is resolved from the package's own manifest, so the launcher never has
 * to guess at a path inside node_modules.
 *
 *   node scripts/node24.mjs next dev apps/web
 *   node scripts/node24.mjs eve build
 */

import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";

const REQUIRED_MAJOR = 24;

/** The major version of a node executable, or null if it cannot be read. */
function majorVersion(executable) {
  try {
    const output = execFileSync(executable, ["--version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const match = /^v(\d+)/.exec(output.trim());
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

function isDirectory(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/**
 * Every node that might be new enough, best candidate first.
 *
 * The list is deliberately broad: the point is to work on a machine that
 * has not been set up for this project, without asking anyone to install
 * anything if a suitable node is already lying around.
 */
function candidates() {
  const found = [];
  const add = (path) => {
    if (path && !found.includes(path)) found.push(path);
  };
  const addIn = (dir, ...names) => {
    for (const name of names) add(join(dir, name));
  };

  const home = homedir();
  const roaming = process.env.APPDATA ?? "";
  const local = process.env.LOCALAPPDATA ?? "";

  // An explicit override always wins: MONO_NODE24 may be a directory or
  // the executable itself.
  const override = process.env.MONO_NODE24?.trim();
  if (override) {
    if (existsSync(override) && !isDirectory(override)) add(override);
    else {
      addIn(override, "node.exe", "node");
      addIn(override, "bin", "node");
    }
  }

  // A plain install beside the project.
  addIn(join(home, ".local", "node24"), "node.exe", "node");
  addIn(join(home, ".local", "node24", "bin"), "node");

  // nvm-windows: %APPDATA%\nvm\v24.x\node.exe
  const nvmHome = process.env.NVM_HOME || (roaming ? join(roaming, "nvm") : "");
  if (nvmHome && existsSync(nvmHome)) {
    for (const dir of readdirSync(nvmHome)) {
      if (/^v?24\./.test(dir)) addIn(join(nvmHome, dir), "node.exe", "node");
    }
  }

  // fnm: %APPDATA%\fnm\node-versions\v24.x\installation\node.exe
  const fnmHome = roaming ? join(roaming, "fnm", "node-versions") : "";
  if (fnmHome && existsSync(fnmHome)) {
    for (const dir of readdirSync(fnmHome)) {
      if (/^v?24/.test(dir)) addIn(join(fnmHome, dir, "installation"), "node.exe", "node");
    }
  }

  // nvm for unix: ~/.nvm/versions/node/v24.x/bin/node
  const nvmUnix = join(home, ".nvm", "versions", "node");
  if (existsSync(nvmUnix)) {
    for (const dir of readdirSync(nvmUnix)) {
      if (/^v?24\./.test(dir)) addIn(join(nvmUnix, dir, "bin"), "node");
    }
  }

  // volta
  addIn(join(home, ".volta", "bin"), "node");

  // The standard install directory, and finally the node already running.
  addIn("C:\\Program Files\\nodejs", "node.exe");
  add(process.execPath);

  return found;
}

function findNode() {
  for (const executable of candidates()) {
    if (!existsSync(executable)) continue;
    const major = majorVersion(executable);
    if (major !== null && major >= REQUIRED_MAJOR) return executable;
  }
  return null;
}

/**
 * The script a package's bin points at.
 *
 * Reading the manifest means the launcher keeps working when a package
 * moves its entry point around, which is the one thing a hard-coded path
 * would not.
 */
function resolveBin(pkg) {
  const manifest = join(process.cwd(), "node_modules", pkg, "package.json");
  if (!existsSync(manifest)) return null;
  try {
    const data = JSON.parse(readFileSync(manifest, "utf8"));
    const bin = data.bin;
    if (!bin) return null;
    if (typeof bin === "string") return resolve(dirname(manifest), bin);
    const entry = bin[pkg] ?? Object.values(bin)[0];
    return entry ? resolve(dirname(manifest), entry) : null;
  } catch {
    return null;
  }
}

/**
 * Reads a dotenv file into a plain object.
 *
 * Only what dotenv itself does: `KEY=value`, optional `export`, optional
 * quotes, `#` comments. A value that is already in the environment is left
 * alone, which is the rule dotenv follows too.
 */
function readEnvFile(path) {
  const values = {};
  if (!existsSync(path)) return values;

  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return values;
  }

  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;

    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      const comment = value.indexOf(" #");
      if (comment !== -1) value = value.slice(0, comment).trim();
    }

    values[match[1]] = value;
  }

  return values;
}

function fail(message) {
  console.error(`[mono] ${message}`);
  console.error("");
  console.error("  eve needs Node 24 or newer. Install it — nvm-windows, fnm and");
  console.error("  Volta all work — or point MONO_NODE24 at a node 24 executable:");
  console.error("");
  console.error("    set MONO_NODE24=C:\\path\\to\\node24");
  process.exit(1);
}

const [pkg, ...args] = process.argv.slice(2);
if (!pkg) fail("No command given.");

const node = findNode();
if (!node) {
  fail(
    `No Node ${REQUIRED_MAJOR}+ found. This machine's node is ${
      majorVersion(process.execPath) ?? "unknown"
    }.`,
  );
}

if (resolve(node) !== resolve(process.execPath)) {
  console.log(`[mono] using Node ${majorVersion(node)} (${node})`);
}

// The child's own `node` calls have to resolve to the same binary, so the
// directory goes to the front of PATH as well.
const env = { ...process.env };
env.PATH = `${dirname(node)}${delimiter}${env.PATH ?? ""}`;

// The repo's own secrets have to reach the agent, exactly as they did when
// npm ran the script directly.
//
// They go through the environment rather than a `--env-file` flag: Next copies
// its own argv into NODE_OPTIONS for the worker processes it starts, and Node
// refuses `--env-file` there.
for (const name of [".env", ".env.local"]) {
  for (const [key, value] of Object.entries(readEnvFile(join(process.cwd(), name)))) {
    // The real environment wins, exactly as it does with a dotenv file.
    if (env[key] === undefined) env[key] = value;
  }
}

// The command is either a package with a bin — `next`, `eve` — or a script
// path. Both run under the chosen node.
const script = /\.(mjs|cjs|js)$/.test(pkg) ? resolve(pkg) : resolveBin(pkg);
const child = script
  ? spawn(node, [script, ...args], { stdio: "inherit", env })
  : spawn(pkg, args, { stdio: "inherit", env, shell: true });

child.on("error", (error) => fail(`Could not run ${pkg}: ${error.message}`));

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
