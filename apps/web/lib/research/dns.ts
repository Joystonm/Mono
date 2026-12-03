import { promises as dns } from "node:dns";

export interface MxResult {
  domain: string;
  hosts: string[];
  hasMx: boolean;
  /** RFC 5321 allows an A/AAAA record to act as an implicit mail exchanger. */
  hasAddressFallback: boolean;
  error?: string;
}

/** A resolver that hangs must not hold the research stage open. */
const DNS_TIMEOUT_MS = 6_000;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("DNS lookup timed out")), DNS_TIMEOUT_MS);
      timer.unref?.();
    }),
  ]);
}

export async function resolveMailRouting(domain: string): Promise<MxResult> {
  const clean = domain.trim().toLowerCase().replace(/^@/, "");
  const base: MxResult = { domain: clean, hosts: [], hasMx: false, hasAddressFallback: false };

  try {
    const records = await withTimeout(dns.resolveMx(clean));
    base.hosts = records
      .sort((a, b) => a.priority - b.priority)
      .map((record) => record.exchange)
      .filter(Boolean);
    base.hasMx = base.hosts.length > 0;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENODATA" && code !== "ENOTFOUND") {
      base.error = error instanceof Error ? error.message : String(error);
    }
  }

  if (!base.hasMx) {
    try {
      const addresses = await withTimeout(dns.resolve4(clean));
      base.hasAddressFallback = addresses.length > 0;
    } catch {
      /* no address record either */
    }
  }

  return base;
}

/** Reverse-ish check: does the domain resolve at all? */
export async function domainResolves(domain: string): Promise<boolean> {
  try {
    const addresses = await dns.resolve4(domain);
    return addresses.length > 0;
  } catch {
    try {
      const addresses = await dns.resolve6(domain);
      return addresses.length > 0;
    } catch {
      return false;
    }
  }
}
