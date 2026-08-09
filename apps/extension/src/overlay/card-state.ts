/**
 * Per-card parse state machine (P3-T1).
 * UNPARSED → COLLAPSED_PARSED → EXPANDED_PARSED
 * Ambiguous flight-number extraction downgrades to collapsed posture.
 */

import type { ExtractedFlightCard, ParseGoogleFlightsResult } from '../parsing';
import type { CardParsePhase } from './messages';

const FLIGHT_NUMBER_STRICT = /^[A-Z0-9]{2,3}\d{1,4}$/;

export function classifyCardPhase(card: ExtractedFlightCard): CardParsePhase {
  if (!card.expanded) return 'COLLAPSED_PARSED';
  const raw = (card.flightNumber.value ?? '').toUpperCase();
  const fn =
    raw
      .replace(/flight\s*number\s*/i, '')
      .match(/[A-Z0-9]{2,3}\s*\d{1,4}/)?.[0]
      ?.replace(/\s+/g, '') ?? '';
  if (!fn || !FLIGHT_NUMBER_STRICT.test(fn)) {
    // Ambiguity → collapsed posture (never guess)
    return 'COLLAPSED_PARSED';
  }
  return 'EXPANDED_PARSED';
}

export function contentFingerprint(cardEl: Element): string {
  const text = (cardEl.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
  const expanded = cardEl.getAttribute('aria-expanded') ?? '';
  return `${expanded}|${text.length}|${text}`;
}

export function isRoundTripPage(doc: Document): boolean {
  const body = doc.body?.innerText ?? '';
  if (/Round trip/i.test(body) && /Return/i.test(body)) {
    // Presence of return date control with a value often indicates round-trip results
    const returnInput = doc.querySelector('input[aria-label*="Return" i]');
    const val = (returnInput as HTMLInputElement | null)?.value;
    if (val && val.trim()) return true;
  }
  return false;
}

export function pickBestOffer(
  comparisons: Array<{ offer_id: string; match: { verdict: string; confidence: number } }>,
  offers: Array<{ offer_id: string; points: number }>,
  phase: CardParsePhase,
): { offerId: string; verdict: 'MATCHED' | 'POSSIBLE_MATCH' } | null {
  const byId = new Map(offers.map((o) => [o.offer_id, o]));
  const ranked = comparisons
    .map((c) => ({ ...c, offer: byId.get(c.offer_id) }))
    .filter((c) => c.offer && c.match.verdict !== 'NO_MATCH')
    .sort((a, b) => {
      const order = (v: string) => (v === 'MATCHED' ? 0 : v === 'POSSIBLE_MATCH' ? 1 : 2);
      const d = order(a.match.verdict) - order(b.match.verdict);
      if (d !== 0) return d;
      return (a.offer?.points ?? Infinity) - (b.offer?.points ?? Infinity);
    });

  const top = ranked[0];
  if (!top?.offer) return null;

  // Client-side gate: never show MATCHED without expanded flight-number parse
  if (top.match.verdict === 'MATCHED' && phase !== 'EXPANDED_PARSED') {
    return { offerId: top.offer.offer_id, verdict: 'POSSIBLE_MATCH' };
  }
  if (top.match.verdict === 'MATCHED') {
    return { offerId: top.offer.offer_id, verdict: 'MATCHED' };
  }
  if (top.match.verdict === 'POSSIBLE_MATCH') {
    return { offerId: top.offer.offer_id, verdict: 'POSSIBLE_MATCH' };
  }
  return null;
}

export function summarizeParseFailure(parsed: ParseGoogleFlightsResult): string {
  return parsed.message || 'EXTRACTION_FAILURE';
}
