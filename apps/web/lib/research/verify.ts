import { createHash } from "node:crypto";
import type { VerificationStatus } from "@mono/types";
import { resolveMailRouting } from "./dns";
import { USER_AGENT, withTimeout } from "./http";

/**
 * Email verification for Mono.
 *
 * Mono only ever reports what it can actually observe. An address is called
 * `verified` when it was seen verbatim on a public page; `likely` when it was
 * derived from a pattern the domain is known to use *and* the domain accepts
 * mail; `unverified` when nothing corroborates it. Nothing is ever invented.
 */

/** Shared mailboxes that are not a person. */
const ROLE_LOCALS = new Set([
  "info", "contact", "hello", "hi", "support", "sales", "team", "office",
  "admin", "administrator", "help", "inquiries", "inquiry", "enquiries", "mail",
  "email", "general", "reception", "careers", "jobs", "job", "hiring", "recruit",
  "recruitment", "recruiting", "hr", "people", "talent", "press", "media", "pr",
  "marketing", "legal", "billing", "accounts", "finance", "invoice", "security",
  "abuse", "noreply", "no-reply", "donotreply", "postmaster", "webmaster", "hostmaster",
]);

export const ROLE_PATTERN = /^[^@]+@/;

export interface VerifyInput {
  email: string;
  /** The company's own domain, used to judge whether the address belongs. */
  companyDomain?: string;
  /** True when the address was read directly off a public page. */
  observedOnPublicPage?: boolean;
  /** True when the address follows a pattern already seen on this domain. */
  patternConfirmed?: boolean;
  /** Name of the person, used to tell `john.smith@` from `info@`. */
  personName?: string;
}

export interface VerifyResult {
  email: string;
  domain: string;
  status: VerificationStatus;
  confidence: number;
  signals: string[];
  mailHosts: string[];
  notes: string[];
  isRoleAddress: boolean;
}

const SYNTAX = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

export function isRoleAddress(email: string): boolean {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  const base = local.replace(/\+.*$/, "");
  if (ROLE_LOCALS.has(base)) return true;
  return /^(jobs?|careers?|recruit(ing|ment)?|hiring|talent|hr|people)[\d._-]*$/.test(base);
}

/** Gravatar publishes a profile when an address has been used to sign up. */
async function gravatarHit(email: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const hash = createHash("md5").update(email.trim().toLowerCase()).digest("hex");
    const response = await fetch(`https://api.gravatar.com/v3/profiles/${hash}`, {
      headers: { "user-agent": USER_AGENT },
      signal: withTimeout(10_000, signal),
    });
    if (!response.ok) return false;
    const payload = (await response.json()) as { entry?: unknown[] };
    return Array.isArray(payload.entry) && payload.entry.length > 0;
  } catch {
    return false;
  }
}

/** A GitHub account registered with that address confirms the mailbox is real. */
async function githubHit(email: string, signal?: AbortSignal): Promise<boolean> {
  try {
    const url = new URL("https://api.github.com/search/users");
    url.searchParams.set("q", `${email} in:email`);
    const response = await fetch(url, {
      headers: { accept: "application/vnd.github+json", "user-agent": USER_AGENT },
      signal: withTimeout(10_000, signal),
    });
    if (!response.ok) return false;
    const payload = (await response.json()) as { total_count?: number };
    return (payload.total_count ?? 0) > 0;
  } catch {
    return false;
  }
}

export async function verifyEmail(
  input: VerifyInput,
  signal?: AbortSignal,
): Promise<VerifyResult> {
  const email = input.email.trim().toLowerCase();
  const domain = email.split("@")[1] ?? "";
  const signals: string[] = [];
  const notes: string[] = [];

  if (!SYNTAX.test(email) || !domain.includes(".")) {
    return {
      email,
      domain,
      status: "invalid",
      confidence: 0,
      signals: ["malformed"],
      mailHosts: [],
      notes: ["Address is not a syntactically valid mailbox."],
      isRoleAddress: false,
    };
  }
  signals.push("syntax-valid");

  const role = isRoleAddress(email);
  if (role) signals.push("role-mailbox");

  const routing = await resolveMailRouting(domain);
  if (routing.hasMx) {
    signals.push("mx");
  } else if (routing.hasAddressFallback) {
    signals.push("a-fallback");
  } else {
    signals.push("no-mx");
  }
  if (routing.error) notes.push(routing.error);

  if (input.companyDomain && domain !== input.companyDomain.toLowerCase()) {
    signals.push("other-domain");
    notes.push(`Address domain differs from the company domain (${input.companyDomain}).`);
  }

  if (input.observedOnPublicPage) signals.push("public-page");
  if (input.patternConfirmed) signals.push("pattern");

  let confidence = 0.2;
  if (routing.hasMx) confidence += 0.2;
  if (routing.hasAddressFallback) confidence += 0.1;
  if (input.observedOnPublicPage) confidence += 0.4;
  if (input.patternConfirmed) confidence += 0.15;

  const [gravatar, github] = await Promise.all([
    gravatarHit(email, signal),
    githubHit(email, signal),
  ]);
  if (gravatar) {
    signals.push("gravatar");
    confidence += 0.25;
  }
  if (github) {
    signals.push("github-account");
    confidence += 0.2;
  }

  let status: VerificationStatus;
  if (role) {
    status = "role";
    confidence = Math.min(confidence, 0.6);
  } else if (input.observedOnPublicPage) {
    status = "verified";
  } else if (input.patternConfirmed && routing.hasMx) {
    status = "likely";
  } else if (!routing.hasMx && !routing.hasAddressFallback) {
    status = "invalid";
    confidence = Math.min(confidence, 0.3);
    notes.push("The domain publishes no mail exchanger, so mail to this address cannot be delivered.");
  } else {
    status = "unverified";
    confidence = Math.min(confidence, 0.55);
  }

  confidence = Math.max(0, Math.min(0.99, Number(confidence.toFixed(2))));

  return { email, domain, status, confidence, signals, mailHosts: routing.hosts, notes, isRoleAddress: role };
}

/** Derive candidate addresses for a person from a confirmed domain pattern. */
export function deriveCandidates(
  firstName: string,
  lastName: string,
  domain: string,
): { email: string; pattern: string }[] {
  const first = firstName.trim().toLowerCase().replace(/[^a-z]/g, "");
  const last = lastName.trim().toLowerCase().replace(/[^a-z]/g, "");
  if (!first || !domain) return [];

  const candidates: { email: string; pattern: string }[] = [];
  const push = (email: string, pattern: string) => {
    if (!candidates.some((c) => c.email === email)) candidates.push({ email, pattern });
  };

  if (last) {
    push(`${first}.${last}@${domain}`, "first.last");
    push(`${first}${last}@${domain}`, "firstlast");
    push(`${first[0]}${last}@${domain}`, "flast");
    push(`${first}_${last}@${domain}`, "first_last");
    push(`${last}.${first}@${domain}`, "last.first");
  }
  push(`${first}@${domain}`, "first");

  return candidates;
}

/** Which email pattern does this domain use? */
export function patternKey(localPart: string): string {
  const local = localPart.toLowerCase();
  if (/^[a-z]+\.[a-z]+$/.test(local)) return "first.last";
  if (/^[a-z]+_[a-z]+$/.test(local)) return "first_last";
  if (/^[a-z]+[0-9]+$/.test(local)) return "firstlast+number";
  if (/^[a-z][a-z]+$/.test(local) && local.length > 3) return "flast";
  if (/^[a-z]+[0-9]+$/.test(local)) return "first+number";
  return "first";
}
