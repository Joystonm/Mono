import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "@/lib/mono/store";
import { hashPassword, verifyPassword } from "./password";

/**
 * The accounts of a local workspace.
 *
 * Mono's own account book, for the mode where there is no Supabase project:
 * a small JSON file next to the research, holding an id, an email and a
 * password hash. Nothing else — no reset flow, no third-party mail, no
 * server to keep alive.
 *
 * It is deliberately modest. Each account gets its own directory of research
 * under `data/accounts/<id>/`, so two people on one machine never see each
 * other's contacts.
 */

export type Account = {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
};

function accountsPath(): string {
  return join(dataDir(), "accounts.json");
}

export function readAccounts(): Account[] {
  const path = accountsPath();
  if (!existsSync(path)) return [];
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { accounts?: Account[] };
    return Array.isArray(parsed.accounts) ? parsed.accounts : [];
  } catch {
    return [];
  }
}

function writeAccounts(accounts: Account[]): void {
  const dir = dataDir();
  mkdirSync(dir, { recursive: true });

  // Written to a temporary file and renamed, so a crash mid-write cannot
  // leave a half-written account book behind.
  const target = accountsPath();
  const temporary = `${target}.tmp`;
  writeFileSync(temporary, JSON.stringify({ accounts }, null, 2), "utf8");
  renameSync(temporary, target);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Creates an account.
 *
 * The email has to be one nobody has used here — the same rule Supabase
 * applies — and the password is hashed before it is written.
 */
export async function createAccount(email: string, password: string): Promise<Account> {
  const clean = normalizeEmail(email);
  const accounts = readAccounts();
  if (accounts.some((account) => account.email === clean)) {
    throw new Error("An account already uses that email address.");
  }

  const account: Account = {
    id: crypto.randomUUID(),
    email: clean,
    passwordHash: await hashPassword(password),
    createdAt: new Date().toISOString(),
  };

  writeAccounts([...accounts, account]);
  return account;
}

/** The account for an email and password, or null if they do not match. */
export async function authenticate(email: string, password: string): Promise<Account | null> {
  const account = readAccounts().find((entry) => entry.email === normalizeEmail(email));
  if (!account) return null;
  return (await verifyPassword(password, account.passwordHash)) ? account : null;
}
