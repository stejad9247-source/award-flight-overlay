/**
 * Per-card parse state machine (P3-T1).
 * UNPARSED → COLLAPSED_PARSED → EXPANDED_PARSED
 * Ambiguous flight-number extraction downgrades to collapsed posture.
 */

import type { ExtractedFlightCard, ParseGoogleFlightsResult } from '../parsing';
import { GF_SELECTORS } from '../parsing/google-flights-selectors';
import { API_OFFLINE_ID, BADGE_ATTR } from './badge';
import type { CardParsePhase } from './messages';

const FLIGHT_NUMBER_STRICT = /^[A-Z0-9]{2,3}\d{1,4}$/;
const COLLAPSED_TIME_WINDOW_MIN = 60;

function clockToken(raw: string | null): string {
  if (!raw) return '';
  const m = raw.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return raw.replace(/\s+/g, ' ').trim();
  const ap = (m[3] ?? '').toUpperCase();
  return `${Number(m[1])}:${m[2]}${ap ? ` ${ap}` : ''}`;
}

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

function hostCardText(cardEl: Element): string {
  const parts: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as Element;
      if (el.hasAttribute(BADGE_ATTR) || el.id === API_OFFLINE_ID) return;
      for (const child of el.childNodes) walk(child);
      return;
    }
    if (n.nodeType === Node.TEXT_NODE) parts.push(n.textContent ?? '');
  };
  walk(cardEl);
  return parts.join('').replace(/\s+/g, ' ').trim().slice(0, 400);
}

export function contentFingerprint(cardEl: Element): string {
  const text = hostCardText(cardEl);
  const expanded = cardEl.getAttribute('aria-expanded') ?? '';
  return `${expanded}|${text.length}|${text}`;
}

/** Stable skip-key from parsed fields so host noise / node replacement does not refetch. */
export function itineraryFingerprint(
  card: ExtractedFlightCard,
  phase: CardParsePhase,
  cardEl?: Element,
): string {
  const fn = phase === 'EXPANDED_PARSED' ? (card.flightNumber.value ?? '') : '';
  const dep = clockToken(cardDepartureClock(card, cardEl) ?? card.departureTime.value);
  const air = (card.airline.value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const identity =
    dep && air ? `${dep}|${air}` : cardEl ? hostCardText(cardEl).slice(0, 160) : `${dep}|${air}`;
  return [
    phase,
    identity,
    String(card.stops.value ?? ''),
    String(card.price.value ?? ''),
    card.currency.value ?? '',
    fn,
  ].join('|');
}

export function clockMinutesFromIso(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const m = String(iso).match(/T(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function departureDeltaMinutes(hostIso: string, offerIso: string): number | null {
  const a = clockMinutesFromIso(hostIso);
  const b = clockMinutesFromIso(offerIso);
  if (a == null || b == null) return null;
  const d = Math.abs(a - b);
  return Math.min(d, 24 * 60 - d);
}

export function collapsedTimeWindowOk(hostDepIso: string, offerDepIso: string): boolean {
  const delta = departureDeltaMinutes(hostDepIso, offerDepIso);
  return delta != null && delta <= COLLAPSED_TIME_WINDOW_MIN;
}

/** Minutes from midnight for "6:00 AM", "18:05", or an ISO local datetime. */
export function clockMinutesFromDisplay(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const iso = clockMinutesFromIso(String(raw));
  if (iso != null) return iso;
  const m =
    String(raw).match(/(\d{1,2}):(\d{2})\s*([AP])\.?M\.?/i) ??
    String(raw).match(/(\d{1,2}):(\d{2})(?!\d)/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const ap = m[3]?.toUpperCase();
  if (ap === 'P' || ap === 'PM') {
    if (h < 12) h += 12;
  }
  if ((ap === 'A' || ap === 'AM') && h === 12) h = 0;
  if (!ap && h > 23) return null;
  return h * 60 + min;
}

export function timesWithinCollapsedWindow(
  hostRaw: string | null | undefined,
  offerRaw: string | null | undefined,
): boolean {
  const a = clockMinutesFromDisplay(hostRaw);
  const b = clockMinutesFromDisplay(offerRaw);
  if (a == null || b == null) return false;
  const d = Math.abs(a - b);
  return Math.min(d, 24 * 60 - d) <= COLLAPSED_TIME_WINDOW_MIN;
}

const CLOCK_RE = /(\d{1,2}:\d{2}\s*[AP]\.?M\.?)/i;

function normalizeClock(raw: string): string {
  const m = raw.match(/(\d{1,2}):(\d{2})\s*([AP])\.?M\.?/i);
  if (!m) return raw.replace(/\s+/g, ' ').trim();
  return `${Number(m[1])}:${m[2]} ${m[3].toUpperCase()}M`;
}

function departureClockFromAria(cardEl: Element): string | null {
  const labels: string[] = [];
  const self = cardEl.getAttribute('aria-label');
  if (self) labels.push(self);
  for (const n of cardEl.querySelectorAll('[aria-label]')) {
    const v = n.getAttribute('aria-label');
    if (v) labels.push(v);
  }
  for (const label of labels) {
    const dedicated = label.match(/Departure time:?\s*(\d{1,2}:\d{2}\s*[AP]\.?M\.?)/i);
    if (dedicated) return normalizeClock(dedicated[1]);
  }
  for (const label of labels) {
    const leaves = label.match(/Leaves .+? at (\d{1,2}:\d{2}\s*[AP]\.?M\.?)/i);
    if (leaves) return normalizeClock(leaves[1]);
  }
  return null;
}

export function cardDepartureClock(card: ExtractedFlightCard, cardEl?: Element): string | null {
  if (cardEl) {
    const fromAria = departureClockFromAria(cardEl);
    if (fromAria) return fromAria;
    const clocks = [...hostCardText(cardEl).matchAll(new RegExp(CLOCK_RE, 'gi'))].map((m) =>
      normalizeClock(m[1]),
    );
    if (clocks[0]) return clocks[0];
  }
  const fromField = card.departureTime.value;
  if (fromField && clockMinutesFromDisplay(fromField) != null) return fromField;
  return null;
}

export function isoTimeFromClock(raw: string | null | undefined): string | null {
  const mins = clockMinutesFromDisplay(raw);
  if (mins == null) return null;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
}

export function applyHostDepartureClock(
  host: { segments: Array<{ dep_local?: string | Date | null }> },
  clock: string | null,
): void {
  const time = isoTimeFromClock(clock);
  const seg = host.segments[0];
  if (!time || !seg) return;
  const date = String(seg.dep_local ?? '').match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (!date) return;
  seg.dep_local = `${date}T${time}`;
}

export function firstOfferDeparture(
  offers: Array<{ segments?: Array<{ dep_local?: string | Date | null }> }>,
): string | null {
  for (const offer of offers) {
    const dep = offer.segments?.[0]?.dep_local;
    if (dep != null && String(dep).trim()) return String(dep);
  }
  return null;
}

/** When inventory has timed segments, skip hosts that cannot POSSIBLE_MATCH on time/stops. */
export function offerPlausibleForHost(
  host: { segments: Array<{ dep_local?: string | Date | null }> },
  offers: Array<{ segments?: Array<{ dep_local?: string | Date | null }> }>,
): boolean {
  const timed = offers.filter((o) => (o.segments?.length ?? 0) > 0);
  if (timed.length === 0) return true;
  const hostDep = String(host.segments[0]?.dep_local ?? '');
  const hostLen = host.segments.length;
  return timed.some((o) => {
    if ((o.segments?.length ?? 0) !== hostLen) return false;
    return collapsedTimeWindowOk(hostDep, String(o.segments?.[0]?.dep_local ?? ''));
  });
}

/**
 * Round-trip detection from search controls only.
 *
 * Reading `body.innerText` forces a full layout pass, and this runs on every
 * debounced observer cycle over a very large GF document.
 */
export function isRoundTripPage(doc: Document): boolean {
  for (const sel of [
    GF_SELECTORS.searchContext.returnDateInput.aria,
    GF_SELECTORS.searchContext.returnDateInput.structural,
  ]) {
    if (!sel) continue;
    for (const el of doc.querySelectorAll(sel)) {
      const val = (el as HTMLInputElement).value ?? '';
      if (val.trim()) return true;
    }
  }

  for (const sel of [
    GF_SELECTORS.searchContext.tripType.aria,
    GF_SELECTORS.searchContext.tripType.structural,
  ]) {
    if (!sel) continue;
    for (const el of doc.querySelectorAll(sel)) {
      const selected = `${el.getAttribute('aria-label') ?? ''} ${
        (el as HTMLInputElement).value ?? ''
      } ${el.textContent ?? ''}`;
      if (/round\s*trip/i.test(selected)) return true;
    }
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
