/**
 * ECTS estimate from credit hours, by the ECTS definition: "60 ECTS credits are
 * allocated to the learning outcomes and associated workload of a full-time
 * academic year" (ECTS Users' Guide 2015). A degree of N years therefore
 * corresponds to 60 × N ECTS, spread over its total credit hours.
 *
 * This is an estimate for orientation only. It is never stored, never treated
 * as verified, and evaluations mark credit requirements "requires
 * verification" unless a document states ECTS.
 */

export const ECTS_SOURCE = {
  title: "ECTS Users' Guide 2015 (European Commission)",
  // Copy hosted by the Czech Ministry of Education (the EU original is a Publications Office PDF, NC0514068ENN).
  url: "https://archiv.msmt.gov.cz/uploads/odbor_30/Jakub/bologna/ECTS_Users_guide.pdf",
  rule: "60 ECTS = one full-time academic year",
} as const;

export type EctsEstimate = {
  perCreditHour: number;
  totalEcts: number;
  inputs: { years: number; totalCreditHours: number };
};

/** Null unless the degree duration and total credit hours are known and plausible. */
export function estimateEcts(years: number | null, totalCreditHours: number | null): EctsEstimate | null {
  if (!years || !totalCreditHours || years <= 0 || totalCreditHours <= 0) return null;
  const perYear = totalCreditHours / years;
  // Outside ~15–60 credit hours per year the inputs are probably wrong (or not credit hours).
  if (perYear < 15 || perYear > 60) return null;
  const totalEcts = 60 * years;
  return { perCreditHour: round(totalEcts / totalCreditHours, 2), totalEcts, inputs: { years, totalCreditHours } };
}

export function coursesEcts(creditHours: number, estimate: EctsEstimate): number {
  return round(creditHours * (estimate.totalEcts / estimate.inputs.totalCreditHours), 1);
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;
