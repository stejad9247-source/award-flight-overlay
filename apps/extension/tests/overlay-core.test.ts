import { describe, expect, it } from 'vitest';
import { computeCpp } from '../src/overlay/cpp';
import {
  classifyCardPhase,
  contentFingerprint,
  itineraryFingerprint,
  collapsedTimeWindowOk,
  timesWithinCollapsedWindow,
  cardDepartureClock,
  offerPlausibleForHost,
  isRoundTripPage,
  pickBestOffer,
} from '../src/overlay/card-state';
import { BADGE_ATTR, isRelevantHostMutation, isSelfMutation } from '../src/overlay/badge';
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

  it('fingerprints ignore injected overlay badge text', () => {
    const li = document.createElement('li');
    li.setAttribute('aria-expanded', 'false');
    li.append('6:00 AM JetBlue Nonstop $169');
    const before = contentFingerprint(li);
    const badge = document.createElement('button');
    badge.setAttribute(BADGE_ATTR, 'afo-card-1');
    badge.textContent = '~55.2k pts via AAdvantage · est.';
    li.append(badge);
    expect(contentFingerprint(li)).toBe(before);
  });

  it('ignores mutations that only add overlay badge nodes', () => {
    const li = document.createElement('li');
    const badge = document.createElement('button');
    badge.setAttribute(BADGE_ATTR, 'afo-card-1');
    li.append(badge);
    const mutation = {
      target: li,
      addedNodes: [badge],
      removedNodes: [],
    } as unknown as MutationRecord;
    expect(isSelfMutation(mutation)).toBe(true);
  });

  it('does not treat overlay-only removals as self mutations', () => {
    const li = document.createElement('li');
    const badge = document.createElement('button');
    badge.setAttribute(BADGE_ATTR, 'afo-card-1');
    const mutation = {
      type: 'childList',
      target: li,
      addedNodes: [],
      removedNodes: [badge],
    } as unknown as MutationRecord;
    expect(isSelfMutation(mutation)).toBe(false);
    expect(isRelevantHostMutation(mutation)).toBe(true);
  });

  it('itinerary fingerprints stay stable across host-text noise', () => {
    const collapsed = card({
      expanded: false,
      departureTime: { value: '6:00 AM', layer: 'aria', raw: '6:00 AM' },
      airline: { value: 'JetBlue', layer: 'aria', raw: 'JetBlue' },
      price: { value: 169, layer: 'aria', raw: '$169' },
    });
    const a = itineraryFingerprint(collapsed, 'COLLAPSED_PARSED');
    const b = itineraryFingerprint(
      { ...collapsed, duration: { value: '5 hr 59 min', layer: 'aria', raw: '5 hr 59 min' } },
      'COLLAPSED_PARSED',
    );
    expect(a).toBe(b);
  });

  it('treats aria-expanded as a relevant host mutation', () => {
    const li = document.createElement('li');
    const mutation = {
      type: 'attributes',
      attributeName: 'aria-expanded',
      target: li,
      addedNodes: [],
      removedNodes: [],
    } as unknown as MutationRecord;
    expect(isRelevantHostMutation(mutation)).toBe(true);
  });

  it('treats 6:00 vs 8:00 as outside the collapsed ±60 min window', () => {
    expect(collapsedTimeWindowOk('2026-09-16T06:00:00', '2026-09-16T08:00:00')).toBe(false);
    expect(collapsedTimeWindowOk('2026-09-16T07:00:00', '2026-09-16T08:00:00')).toBe(true);
    expect(timesWithinCollapsedWindow('6:00 AM', '2026-09-16T08:00:00')).toBe(false);
    expect(timesWithinCollapsedWindow('7:00 AM', '2026-09-16T08:00:00')).toBe(true);
    expect(timesWithinCollapsedWindow('8:00 AM', '2026-09-16T08:00:00')).toBe(true);
    expect(timesWithinCollapsedWindow('6:00 AM', null)).toBe(false);
    expect(
      offerPlausibleForHost({ segments: [{ dep_local: '2026-09-16T06:00:00' }] }, [
        { segments: [{ dep_local: '2026-09-16T08:00:00' }] },
      ]),
    ).toBe(false);
  });

  it('uses the first clock in a visible dep–arr range, not the arrival', () => {
    const li = document.createElement('li');
    li.append('6:00 AM – 8:59 AM JetBlue Nonstop $179');
    const extracted = card({
      expanded: false,
      departureTime: { value: '8:59 AM', layer: 'aria', raw: 'Arrival time: 8:59 AM' },
    });
    expect(cardDepartureClock(extracted, li)).toMatch(/6:00\s*AM/i);
    const glued = document.createElement('li');
    glued.append('6:00 AM8:59 AM JetBlue');
    expect(cardDepartureClock(extracted, glued)).toMatch(/6:00\s*AM/i);
    expect(
      timesWithinCollapsedWindow(cardDepartureClock(extracted, li), '2026-09-16T08:00:00'),
    ).toBe(false);

    const live = document.createElement('li');
    live.innerHTML =
      '<span aria-label="From 179 US dollars. Arrives Los Angeles at 8:59 AM. Leaves JFK at 6:00 AM."></span>' +
      '<span aria-label="Departure time: 6:00 AM.">6:00 AM</span>' +
      '<span aria-label="Arrival time: 8:59 AM.">8:59 AM</span>';
    expect(cardDepartureClock(extracted, live)).toMatch(/6:00\s*AM/i);
  });
});

describe('round-trip detection', () => {
  function docFrom(body: string): Document {
    return new DOMParser().parseFromString(
      `<!doctype html><html><body>${body}</body></html>`,
      'text/html',
    );
  }

  it('treats a one-way page as one-way even when the type control lists both options', () => {
    const doc = docFrom(
      '<div aria-label="Change ticket type. One way">One way</div>' +
        '<input aria-label="Departure" value="2026-09-16" />',
    );
    expect(isRoundTripPage(doc)).toBe(false);
  });

  it('detects round trip from a filled return date', () => {
    const doc = docFrom(
      '<input aria-label="Departure" value="2026-09-16" />' +
        '<input aria-label="Return" value="2026-09-20" />',
    );
    expect(isRoundTripPage(doc)).toBe(true);
  });

  it('ignores an empty return input left in the DOM by the one-way form', () => {
    const doc = docFrom('<input aria-label="Return" value="" />');
    expect(isRoundTripPage(doc)).toBe(false);
  });

  it('detects round trip from the selected trip-type control', () => {
    const doc = docFrom('<div aria-label="Change ticket type. Round trip">Round trip</div>');
    expect(isRoundTripPage(doc)).toBe(true);
  });

  it('does not read page body text', () => {
    // A results page that merely mentions the words must not disable the overlay.
    const doc = docFrom('<p>Round trip fares and Return policies explained</p>');
    expect(isRoundTripPage(doc)).toBe(false);
  });
});
