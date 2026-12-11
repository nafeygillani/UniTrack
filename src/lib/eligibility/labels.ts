import type { CheckStatus } from "./checks";

export const ELIGIBILITY_LABELS: Record<CheckStatus, string> = {
  MEETS: "Meets",
  LIKELY_MEETS: "Likely meets",
  REQUIRES_VERIFICATION: "Check with university",
  INFORMATION_UNAVAILABLE: "Requirement unknown",
  NEEDS_YOUR_INFO: "Needs your info",
  LIKELY_DOES_NOT_MEET: "Likely does not meet",
  DOES_NOT_MEET: "Does not meet",
  PROCESS_STEP: "Part of the process",
};

export const ELIGIBILITY_DESCRIPTIONS: Record<CheckStatus, string> = {
  MEETS: "Your confirmed profile meets this requirement as written.",
  LIKELY_MEETS: "Meets it based on an estimate or conversion (shown in the details); the university makes the final call.",
  REQUIRES_VERIFICATION: "Cannot be decided automatically: read the requirement or ask the university.",
  INFORMATION_UNAVAILABLE: "This requirement has not been found on an official page yet.",
  NEEDS_YOUR_INFO: "Something is missing from your profile, such as an English test.",
  LIKELY_DOES_NOT_MEET: "Falls short based on an estimate or conversion (shown in the details).",
  DOES_NOT_MEET: "Your confirmed profile falls short of this requirement as written.",
  PROCESS_STEP: "A step of the application (interview, test), not a condition you can check now.",
};

export const REQUIREMENT_LABELS: Record<string, string> = {
  gpa_requirement: "Grade / GPA",
  background_requirement: "Academic background",
  english_requirement: "English",
  other_tests: "Tests and interviews",
};
