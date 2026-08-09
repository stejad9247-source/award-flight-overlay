import { describe, expect, it } from 'vitest';
import { computeCpp } from '../src/overlay/cpp';
import { classifyCardPhase, pickBestOffer } from '../src/overlay/card-state';
import type { ExtractedFlightCard } from '../src/parsing';

function card(partial: Partial<ExtractedFlightCard> & { expanded: boolean }): ExtractedFlightCard {
  const empty = { value: null, layer: null, raw: null };
  return {
    departureTime: empty,
    arrivalTime: empty,
    arrivalNextDay: { value: false, layer: null, raw: null },
    airline: empty,
    operatedBy: empty,
    stops: { value: 0, layer: null, raw: null },
    connectionAirports: { value: [], layer: null, raw: null },
    duration: empty,
    price: { value: 200, layer: null, raw: null },
    currency: { value: 'USD', layer: null, raw: null },
    flightNumber: empty,
    aircraft: empty,
    ...partial,
  };
}

describe('CPP (estimated)', () => {
  it('labels points likely better at >= 1.5¢', () => {
    const r = computeCpp({
      cashPrice: 400,
      awardTaxesFees: 50,
      awardPoints: 20000,
      allowPointsRecommendation: true,
    });
    expect(r.cppCents).toBeCloseTo(1.75, 5);
    expect(r.recommendation).toBe('points_likely_better');
    expect(r.estimated).toBe(true);
  });

  it('forces compare_manually for POSSIBLE_MATCH posture', () => {
    const r = computeCpp({
      cashPrice: 400,
      awardTaxesFees: 50,
      awardPoints: 20000,
      allowPointsRecommendation: false,
    });
    expect(r.recommendation).toBe('compare_manually');
  });

  it('returns incomparable when points are zero', () => {
    const r = computeCpp({ cashPrice: 100, awardTaxesFees: 10, awardPoints: 0 });
    expect(r.cppCents).toBeNull();
    expect(r.recommendation).toBe('incomparable');
  });
});

describe('card phase machine', () => {
  it('keeps collapsed cards in COLLAPSED_PARSED without flight numbers', () => {
    expect(classifyCardPhase(card({ expanded: false }))).toBe('COLLAPSED_PARSED');
  });

  it('upgrades expanded cards with unambiguous flight numbers', () => {
    expect(
      classifyCardPhase(
        card({
          expanded: true,
          flightNumber: { value: 'AA788', layer: 'structural', raw: 'AA788' },
        }),
      ),
    ).toBe('EXPANDED_PARSED');
  });

  it('downgrades ambiguous expanded flight numbers to collapsed posture', () => {
    expect(
      classifyCardPhase(
        card({
          expanded: true,
          flightNumber: { value: 'maybe AA??', layer: 'structural', raw: 'x' },
        }),
      ),
    ).toBe('COLLAPSED_PARSED');
  });

  it('never surfaces MATCHED pick without EXPANDED_PARSED phase', () => {
    const pick = pickBestOffer(
      [
        { offer_id: 'a', match: { verdict: 'MATCHED', confidence: 0.9 } },
        { offer_id: 'b', match: { verdict: 'POSSIBLE_MATCH', confidence: 0.5 } },
      ],
      [
        { offer_id: 'a', points: 30000 },
        { offer_id: 'b', points: 25000 },
      ],
      'COLLAPSED_PARSED',
    );
    expect(pick).toEqual({ offerId: 'a', verdict: 'POSSIBLE_MATCH' });
  });
});
