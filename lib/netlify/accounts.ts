import { hashPassword, verifyPassword } from "../auth/password";
import { asTimestamp } from "../../packages/mono-core/src/time";
import { dbQuery } from "./db";

/**
 * The accounts of a Netlify deployment.
 *
 * A deployment has no writable filesystem, so the account book cannot be a
 * JSON file next to the research — it is a table in Netlify Database. The
 * shape is the same as the local account book: an id, an email and a scrypt
 * password hash, and nothing else.
 *
 * The password never leaves this module in the clear: it is hashed with
 * scrypt before it is written and compared against the hash afterwards.
 */

export type Account = {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
};

type AccountRow = {
  id: string;
  email: string;
  password_hash: string;
  created_at: string | Date;
};

function rowToAccount(row: AccountRow): Account {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    createdAt: asTimestamp(row.created_at),
  };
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
  const existing = await dbQuery<{ id: string }>("select id from accounts where email = $1", [
    clean,
  ]);
  if (existing.length > 0) {
    throw new Error("An account already uses that email address.");
  }

  const account: Account = {
    id: crypto.randomUUID(),
    email: clean,
    passwordHash: await hashPassword(password),
    createdAt: new Date().toISOString(),
  };

  await dbQuery(
    "insert into accounts (id, email, password_hash, created_at) values ($1, $2, $3, $4)",
    [account.id, account.email, account.passwordHash, account.createdAt],
  );

  return account;
}

/** The account for an email and password, or null if they do not match. */
export async function authenticate(email: string, password: string): Promise<Account | null> {
  const rows = await dbQuery<AccountRow>("select * from accounts where email = $1 limit 1", [
    normalizeEmail(email),
  ]);
  const row = rows[0];
  if (!row) return null;

  const account = rowToAccount(row);
  return (await verifyPassword(password, account.passwordHash)) ? account : null;
}

/** The account with an id, or null. */
export async function readAccount(id: string): Promise<Account | null> {
  const rows = await dbQuery<AccountRow>("select * from accounts where id = $1 limit 1", [id]);
  return rows[0] ? rowToAccount(rows[0]) : null;
}
