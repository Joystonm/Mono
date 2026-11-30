import type { VerificationStatus } from "@mono/types";

const LABELS: Record<VerificationStatus, string> = {
  verified: "Verified",
  likely: "Likely",
  unverified: "Unverified",
  invalid: "Invalid",
  role: "Team inbox",
};

const TITLES: Record<VerificationStatus, string> = {
  verified: "The exact address was observed on a public page.",
  likely: "Derived from the domain's confirmed address pattern; the domain accepts mail.",
  unverified: "Derived, but nothing corroborated it.",
  invalid: "Malformed, or the domain has no mail exchanger.",
  role: "A shared team mailbox rather than an individual.",
};

/**
 * The status mark of an address: a coloured square and a word.
 *
 * The confidence is a number, so it sits with the other numbers — the
 * signals line in the directory — rather than inside the mark.
 */
export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return (
    <span className={`badge badge-${status}`} title={TITLES[status]}>
      {LABELS[status]}
    </span>
  );
}
