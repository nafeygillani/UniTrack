/**
 * Verification states for every admission fact (spec §9).
 * Kept in one place so the UI, validators and DB enum stay in sync.
 */
export const VERIFICATION_STATUSES = [
  "CONFIRMED",
  "ESTIMATED",
  "UNANNOUNCED",
  "UNVERIFIED",
  "FAILED_CHECK",
] as const;

export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const VERIFICATION_LABELS: Record<VerificationStatus, string> = {
  CONFIRMED: "Confirmed",
  ESTIMATED: "Estimated",
  UNANNOUNCED: "Unannounced",
  UNVERIFIED: "Unverified",
  FAILED_CHECK: "Check failed",
};

export const VERIFICATION_DESCRIPTIONS: Record<VerificationStatus, string> = {
  CONFIRMED: "Explicitly supported by an official source.",
  ESTIMATED: "Based on historical or indicative information; not officially announced.",
  UNANNOUNCED: "No official information has been published yet.",
  UNVERIFIED: "Could not be reliably confirmed from an official source.",
  FAILED_CHECK: "The official source could not be accessed or processed.",
};

export function isVerificationStatus(value: unknown): value is VerificationStatus {
  return (
    typeof value === "string" &&
    (VERIFICATION_STATUSES as readonly string[]).includes(value)
  );
}
