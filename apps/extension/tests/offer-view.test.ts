import { describe, expect, it } from 'vitest';
import type { AwardOffer, MatchResult } from '@afo/contracts';
import {
  availablePrograms,
  buildOfferRows,
  filterAndSortOffers,
  isSyntheticOffer,
  programLabel,
} from '../src/overlay/offer-view';

function offer(partial: Partial<AwardOffer> & { offer_id: string }): AwardOffer {
  return {
    provider_id: 'mock',
    provider_display_name: 'Mock Award Provider',
    program: 'aa_aadvantage',
    points: 50000,
    taxes_fees: 5.6,
    tax_currency: 'USD',
    cabin: 'economy',
    segments: [],
    seats: 2,
    observed_at: '2026-08-09T12:00:00Z',
    freshness_ttl_seconds: 900,
    verification_status: 'ESTIMATED',
    confidence: 0.8,
    source_metadata: {},
    provenance: {
      provider_id: 'mock',
      provider_display_name: 'Mock',
      observed_at: '2026-08-09T12:00:00Z',
      ingest_method: 'mock',
    },
    match: { verdict: 'POSSIBLE_MATCH', confidence: 0.4, explanation: '', signals: [] },
    ...partial,
  } as AwardOffer;
}

const possible: MatchResult = {
  verdict: 'POSSIBLE_MATCH',
  confidence: 0.6,
  explanation: 'window',
  signals: [],
};

function rowsFor(offers: AwardOffer[]) {
  return buildOfferRows(
    offers,
    offers.map((o) => ({ offer_id: o.offer_id, match: possible })),
  );
}

describe('offer rows', () => {
  it('drops NO_MATCH offers so they are never presented as options', () => {
    const offers = [offer({ offer_id: 'a' }), offer({ offer_id: 'b' })];
    const rows = buildOfferRows(offers, [
      { offer_id: 'a', match: possible },
      {
        offer_id: 'b',
        match: { verdict: 'NO_MATCH', confidence: 0, explanation: 'no', signals: [] },
      },
    ]);
    expect(rows.map((r) => r.offer.offer_id)).toEqual(['a']);
  });

  it('ignores comparisons with no matching offer', () => {
    const rows = buildOfferRows([offer({ offer_id: 'a' })], [
      { offer_id: 'ghost', match: possible },
    ]);
    expect(rows).toEqual([]);
  });
});

describe('synthetic detection', () => {
  it('treats mock inventory as synthetic and imports as real', () => {
    expect(isSyntheticOffer(offer({ offer_id: 'a', provider_id: 'mock' }))).toBe(true);
    expect(
      isSyntheticOffer(
        offer({
          offer_id: 'b',
          provider_id: 'manual_import',
          source_metadata: { user_supplied: true, synthetic: false },
        }),
      ),
    ).toBe(false);
  });

  it('filters synthetic rows out when realDataOnly is set', () => {
    const rows = rowsFor([
      offer({ offer_id: 'mockrow', points: 1000 }),
      offer({
        offer_id: 'mine',
        provider_id: 'manual_import',
        points: 9000,
        source_metadata: { user_supplied: true },
      }),
    ]);
    const out = filterAndSortOffers(rows, null, { realDataOnly: true });
    expect(out.map((r) => r.offer.offer_id)).toEqual(['mine']);
  });
});

describe('sorting', () => {
  const rows = rowsFor([
    offer({ offer_id: 'cheap', points: 10000, taxes_fees: 90, seats: 1, program: 'flying_blue' }),
    offer({ offer_id: 'mid', points: 20000, taxes_fees: 5, seats: 4, program: 'aa_aadvantage' }),
    offer({ offer_id: 'dear', points: 40000, taxes_fees: 50, seats: 2, program: 'united_mileageplus' }),
  ]);

  it('defaults to cheapest points first', () => {
    expect(filterAndSortOffers(rows, null).map((r) => r.offer.offer_id)).toEqual([
      'cheap',
      'mid',
      'dear',
    ]);
  });

  it('sorts by lowest taxes', () => {
    expect(filterAndSortOffers(rows, null, { sort: 'taxes' }).map((r) => r.offer.offer_id)).toEqual([
      'mid',
      'dear',
      'cheap',
    ]);
  });

  it('sorts most seats first', () => {
    expect(filterAndSortOffers(rows, null, { sort: 'seats' }).map((r) => r.offer.offer_id)).toEqual([
      'mid',
      'dear',
      'cheap',
    ]);
  });

  it('sorts best cents-per-point first and sinks unknown CPP', () => {
    // cash 400: cheap -> (400-90)/10000 = 3.10c, mid -> 1.975c, dear -> 0.875c
    const out = filterAndSortOffers(rows, 400, { sort: 'cpp' });
    expect(out.map((r) => r.offer.offer_id)).toEqual(['cheap', 'mid', 'dear']);
    expect(out[0].cppCents).toBeCloseTo(3.1, 5);

    const noCash = filterAndSortOffers(rows, null, { sort: 'cpp' });
    expect(noCash.every((r) => r.cppCents === null)).toBe(true);
  });

  it('sorts alphabetically by display label, not by program id', () => {
    // "Air France/KLM Flying Blue" < "American AAdvantage" < "United MileagePlus"
    expect(
      filterAndSortOffers(rows, null, { sort: 'program' }).map((r) => r.programLabel),
    ).toEqual([
      'Air France/KLM Flying Blue',
      'American AAdvantage',
      'United MileagePlus',
    ]);
  });
});

describe('filters', () => {
  const rows = rowsFor([
    offer({ offer_id: 'a', points: 10000, seats: 1, program: 'aa_aadvantage' }),
    offer({ offer_id: 'b', points: 60000, seats: 5, program: 'flying_blue' }),
  ]);

  it('caps by max points', () => {
    expect(
      filterAndSortOffers(rows, null, { maxPoints: 20000 }).map((r) => r.offer.offer_id),
    ).toEqual(['a']);
  });

  it('requires a minimum seat count', () => {
    expect(
      filterAndSortOffers(rows, null, { minSeats: 3 }).map((r) => r.offer.offer_id),
    ).toEqual(['b']);
  });

  it('restricts to selected programs', () => {
    expect(
      filterAndSortOffers(rows, null, { programs: ['flying_blue'] }).map((r) => r.offer.offer_id),
    ).toEqual(['b']);
  });

  it('treats an empty program selection as no filter', () => {
    expect(filterAndSortOffers(rows, null, { programs: [] })).toHaveLength(2);
  });
});

describe('labels', () => {
  it('uses curated names and humanizes unknown programs', () => {
    expect(programLabel('aa_aadvantage')).toBe('American AAdvantage');
    expect(programLabel('some_new_program')).toBe('Some New Program');
  });

  it('lists available programs alphabetically for the filter control', () => {
    const rows = rowsFor([
      offer({ offer_id: 'a', program: 'united_mileageplus' }),
      offer({ offer_id: 'b', program: 'aa_aadvantage' }),
      offer({ offer_id: 'c', program: 'aa_aadvantage' }),
    ]);
    expect(availablePrograms(rows).map((p) => p.id)).toEqual([
      'aa_aadvantage',
      'united_mileageplus',
    ]);
  });
});
