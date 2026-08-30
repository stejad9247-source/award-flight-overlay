/**
 * Filtering, sorting, and labeling for the side-panel offer list.
 *
 * Kept free of React so the ranking rules can be tested directly — they decide
 * what the user believes is the best redemption.
 */

import type { AwardOffer, MatchResult } from '@afo/contracts';
import { computeCpp } from './cpp';

export type OfferSortKey = 'points' | 'taxes' | 'cpp' | 'seats' | 'program';

export interface OfferRow {
  offer: AwardOffer;
  match: MatchResult;
}

export interface OfferFilters {
  /** Exclude synthetic mock inventory; show only user-imported/real rows. */
  realDataOnly?: boolean;
  programs?: string[];
  maxPoints?: number | null;
  minSeats?: number | null;
  sort?: OfferSortKey;
}

export interface DecoratedOffer extends OfferRow {
  programLabel: string;
  /** null when cash price is unknown or inputs are incomparable. */
  cppCents: number | null;
  isSynthetic: boolean;
}

const PROGRAM_LABELS: Record<string, string> = {
  aa_aadvantage: 'American AAdvantage',
  air_canada_aeroplan: 'Air Canada Aeroplan',
  alaska_mileage_plan: 'Alaska Mileage Plan',
  delta_skymiles: 'Delta SkyMiles',
  flying_blue: 'Air France/KLM Flying Blue',
  jetblue_trueblue: 'JetBlue TrueBlue',
  united_mileageplus: 'United MileagePlus',
};

export function programLabel(program: string): string {
  return (
    PROGRAM_LABELS[program] ??
    program
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Mock inventory is generated; anything else came from the user or a provider. */
export function isSyntheticOffer(offer: AwardOffer): boolean {
  if (offer.provider_id === 'mock') return true;
  return offer.source_metadata?.synthetic === true;
}

export function decorateOffer(row: OfferRow, cashPrice: number | null): DecoratedOffer {
  const cpp =
    cashPrice == null
      ? null
      : computeCpp({
          cashPrice,
          awardTaxesFees: row.offer.taxes_fees,
          awardPoints: row.offer.points,
          // Per-row value only; the headline recommendation stays gated on verdict.
          allowPointsRecommendation: false,
        }).cppCents;

  return {
    ...row,
    programLabel: programLabel(row.offer.program),
    cppCents: cpp,
    isSynthetic: isSyntheticOffer(row.offer),
  };
}

function compare(a: DecoratedOffer, b: DecoratedOffer, sort: OfferSortKey): number {
  switch (sort) {
    case 'taxes':
      return a.offer.taxes_fees - b.offer.taxes_fees;
    case 'seats':
      // Most seats first; unknown seat counts sink rather than lead.
      return (b.offer.seats ?? -1) - (a.offer.seats ?? -1);
    case 'cpp': {
      // Higher cents-per-point is a better redemption; unknown CPP sinks.
      const av = a.cppCents ?? -Infinity;
      const bv = b.cppCents ?? -Infinity;
      return bv - av;
    }
    case 'program':
      return a.programLabel.localeCompare(b.programLabel);
    case 'points':
    default:
      return a.offer.points - b.offer.points;
  }
}

export function buildOfferRows(
  offers: AwardOffer[],
  comparisons: Array<{ offer_id: string; match: MatchResult }>,
): OfferRow[] {
  const byId = new Map(offers.map((o) => [o.offer_id, o]));
  const rows: OfferRow[] = [];
  for (const c of comparisons) {
    const offer = byId.get(c.offer_id);
    // NO_MATCH offers are not this itinerary; never list them as options.
    if (!offer || c.match.verdict === 'NO_MATCH') continue;
    rows.push({ offer, match: c.match });
  }
  return rows;
}

export function filterAndSortOffers(
  rows: OfferRow[],
  cashPrice: number | null,
  filters: OfferFilters = {},
): DecoratedOffer[] {
  const decorated = rows.map((r) => decorateOffer(r, cashPrice));
  const programs = filters.programs?.length ? new Set(filters.programs) : null;

  const kept = decorated.filter((row) => {
    if (filters.realDataOnly && row.isSynthetic) return false;
    if (programs && !programs.has(row.offer.program)) return false;
    if (filters.maxPoints != null && row.offer.points > filters.maxPoints) return false;
    if (filters.minSeats != null && (row.offer.seats ?? 0) < filters.minSeats) return false;
    return true;
  });

  const sort = filters.sort ?? 'points';
  // Stable tiebreak on points then program so equal keys do not reorder between renders.
  return kept.sort(
    (a, b) =>
      compare(a, b, sort) ||
      a.offer.points - b.offer.points ||
      a.offer.program.localeCompare(b.offer.program),
  );
}

export function availablePrograms(rows: OfferRow[]): Array<{ id: string; label: string }> {
  const seen = new Map<string, string>();
  for (const r of rows) seen.set(r.offer.program, programLabel(r.offer.program));
  return [...seen.entries()]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}
