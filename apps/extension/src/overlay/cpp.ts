/**
 * Client-side CPP estimate (PRODUCT.md / ADR-006).
 * Label every result as an estimate — never "savings".
 */

import { CPP_CASH_BETTER_MAX, CPP_POINTS_BETTER_MIN } from '@afo/config';

export type CppRecommendation =
  'points_likely_better' | 'cash_likely_better' | 'compare_manually' | 'incomparable';

export interface CppInputs {
  cashPrice: number;
  awardTaxesFees: number;
  awardPoints: number;
  pointsBetterMin?: number;
  cashBetterMax?: number;
  /** When false (POSSIBLE_MATCH / uncertain), force compare_manually. */
  allowPointsRecommendation?: boolean;
}

export interface CppResult {
  cppCents: number | null;
  recommendation: CppRecommendation;
  recommendationLabel: string;
  inputs: {
    cashPrice: number;
    awardTaxesFees: number;
    awardPoints: number;
    numerator: number | null;
    formula: string;
  };
  estimated: true;
}

export function computeCpp(input: CppInputs): CppResult {
  const pointsBetter = input.pointsBetterMin ?? CPP_POINTS_BETTER_MIN;
  const cashBetter = input.cashBetterMax ?? CPP_CASH_BETTER_MAX;
  const formula = 'CPP = ((ComparableCashPrice - AwardTaxesFees) / AwardPoints) * 100';

  const base = {
    inputs: {
      cashPrice: input.cashPrice,
      awardTaxesFees: input.awardTaxesFees,
      awardPoints: input.awardPoints,
      numerator: null as number | null,
      formula,
    },
    estimated: true as const,
  };

  if (
    !Number.isFinite(input.cashPrice) ||
    !Number.isFinite(input.awardTaxesFees) ||
    !Number.isFinite(input.awardPoints) ||
    input.awardPoints <= 0 ||
    input.cashPrice < 0 ||
    input.awardTaxesFees < 0
  ) {
    return {
      ...base,
      cppCents: null,
      recommendation: 'incomparable',
      recommendationLabel: 'Compare manually (estimated — incomplete inputs)',
    };
  }

  const numerator = input.cashPrice - input.awardTaxesFees;
  base.inputs.numerator = numerator;
  if (numerator < 0) {
    return {
      ...base,
      cppCents: null,
      recommendation: 'incomparable',
      recommendationLabel: 'Compare manually (estimated — taxes exceed cash)',
    };
  }

  const cppCents = (numerator / input.awardPoints) * 100;
  const allowPoints = input.allowPointsRecommendation !== false;

  let recommendation: CppRecommendation = 'compare_manually';
  let recommendationLabel = 'Compare manually (estimated)';

  if (!allowPoints) {
    recommendation = 'compare_manually';
    recommendationLabel = 'Compare manually (estimated — match not confirmed)';
  } else if (cppCents >= pointsBetter) {
    recommendation = 'points_likely_better';
    recommendationLabel = `Points likely better (estimated · ≥${pointsBetter}¢)`;
  } else if (cppCents <= cashBetter) {
    recommendation = 'cash_likely_better';
    recommendationLabel = `Cash likely better (estimated · ≤${cashBetter}¢)`;
  }

  return {
    ...base,
    cppCents,
    recommendation,
    recommendationLabel,
  };
}
