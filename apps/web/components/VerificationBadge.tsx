import type { VerificationStatus } from "@mono/types";
import { CheckIcon } from "./Icons";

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

export function VerificationBadge({
  status,
  confidence,
}: {
  status: VerificationStatus;
  confidence?: number;
}) {
  return (
    <span className={`badge badge-${status}`} title={TITLES[status]}>
      {status === "verified" ? <CheckIcon size={12} /> : null}
      {LABELS[status]}
      {typeof confidence === "number" && confidence > 0 ? (
        <span style={{ opacity: 0.72, fontWeight: 500 }}>{Math.round(confidence * 100)}%</span>
      ) : null}
    </span>
  );
}
