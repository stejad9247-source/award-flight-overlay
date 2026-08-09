/**
 * Fixture-only Google Flights HTML parser (risk-spike).
 * No network. No content-script injection. Selectors only from config module.
 */

import { GF_SELECTORS, type LayeredSelector, type SelectorLayer } from './google-flights-selectors';
import type {
  ExtractedFlightCard,
  ExtractedSearchContext,
  FieldExtraction,
  ParseGoogleFlightsResult,
  ExtractionStatus,
} from './types';

const LAYERS: SelectorLayer[] = ['aria', 'structural', 'className'];

function queryLayer(
  root: ParentNode,
  sel: LayeredSelector,
): { el: Element | null; layer: SelectorLayer | null } {
  for (const layer of LAYERS) {
    const css = sel[layer];
    if (!css) continue;
    const el = root.querySelector(css);
    if (el) return { el, layer };
  }
  return { el: null, layer: null };
}

function queryAllLayer(
  root: ParentNode,
  sel: LayeredSelector,
): { els: Element[]; layer: SelectorLayer | null } {
  for (const layer of LAYERS) {
    const css = sel[layer];
    if (!css) continue;
    const els = Array.from(root.querySelectorAll(css));
    if (els.length) return { els, layer };
  }
  return { els: [], layer: null };
}

function textOf(el: Element | null): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function ariaOf(el: Element | null): string {
  return (el?.getAttribute('aria-label') ?? '').trim();
}

function fieldFrom(
  root: ParentNode,
  sel: LayeredSelector,
  pick: (el: Element) => string,
): FieldExtraction {
  const { el, layer } = queryLayer(root, sel);
  if (!el || !layer) return { value: null, layer: null, raw: null };
  const raw = pick(el) || textOf(el);
  return { value: raw || null, layer, raw };
}

function parseStops(raw: string | null): number | null {
  if (!raw) return null;
  if (/nonstop|direct/i.test(raw)) return 0;
  const m = raw.match(/(\d+)\s*stop/i);
  return m ? Number(m[1]) : null;
}

function parsePrice(raw: string | null): {
  amount: number | null;
  currency: string | null;
} {
  if (!raw) return { amount: null, currency: null };
  const currency = /€/.test(raw) ? 'EUR' : /£/.test(raw) ? 'GBP' : 'USD';
  const m = raw.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
  return { amount: m ? Number(m[1]) : null, currency };
}

function parseConnections(raw: string | null): string[] {
  if (!raw) return [];
  const codes = raw.toUpperCase().match(/\b[A-Z]{3}\b/g);
  return codes ?? [];
}

function arrivalNextDay(raw: string | null): boolean {
  if (!raw) return false;
  return /\+\s*1\b|next day|arrives next/i.test(raw);
}

function tally(
  breakdown: ParseGoogleFlightsResult['layerBreakdown'],
  field: string,
  layer: SelectorLayer | null,
) {
  if (!layer) return;
  breakdown[field] ??= {};
  breakdown[field][layer] = (breakdown[field][layer] ?? 0) + 1;
}

function extractSearch(doc: Document): ExtractedSearchContext {
  const origin = fieldFrom(
    doc,
    GF_SELECTORS.searchContext.originInput,
    (el) => (el as HTMLInputElement).value || ariaOf(el) || textOf(el),
  );
  const destination = fieldFrom(
    doc,
    GF_SELECTORS.searchContext.destinationInput,
    (el) => (el as HTMLInputElement).value || ariaOf(el) || textOf(el),
  );
  const departureDate = fieldFrom(
    doc,
    GF_SELECTORS.searchContext.departureDate,
    (el) => (el as HTMLInputElement).value || ariaOf(el) || textOf(el),
  );
  // Normalize airport codes from values like "JFK" or "New York (JFK)"
  const code = (v: string | null) => {
    if (!v) return null;
    const m = v.toUpperCase().match(/\b([A-Z]{3})\b/);
    return m?.[1] ?? v;
  };
  return {
    origin: { ...origin, value: code(origin.value) },
    destination: { ...destination, value: code(destination.value) },
    departureDate,
  };
}

function extractCard(card: Element): ExtractedFlightCard {
  const expandedHit = queryLayer(card, GF_SELECTORS.card.expandedMarker);
  const expanded = Boolean(expandedHit.el) || card.getAttribute('aria-expanded') === 'true';

  const dep = fieldFrom(card, GF_SELECTORS.card.departureTime, (el) => ariaOf(el) || textOf(el));
  const arr = fieldFrom(card, GF_SELECTORS.card.arrivalTime, (el) => ariaOf(el) || textOf(el));
  const airline = fieldFrom(card, GF_SELECTORS.card.airline, (el) => ariaOf(el) || textOf(el));
  const operatedBy = fieldFrom(
    card,
    GF_SELECTORS.card.operatedBy,
    (el) => ariaOf(el) || textOf(el),
  );
  const stopsRaw = fieldFrom(card, GF_SELECTORS.card.stops, (el) => ariaOf(el) || textOf(el));
  const connRaw = fieldFrom(card, GF_SELECTORS.card.connections, (el) => ariaOf(el) || textOf(el));
  const duration = fieldFrom(card, GF_SELECTORS.card.duration, (el) => ariaOf(el) || textOf(el));
  const priceRaw = fieldFrom(card, GF_SELECTORS.card.price, (el) => ariaOf(el) || textOf(el));
  const { amount, currency } = parsePrice(priceRaw.value);
  const flightNumber = fieldFrom(
    card,
    GF_SELECTORS.card.flightNumber,
    (el) => ariaOf(el) || textOf(el),
  );
  const aircraft = fieldFrom(card, GF_SELECTORS.card.aircraft, (el) => ariaOf(el) || textOf(el));

  return {
    departureTime: dep,
    arrivalTime: arr,
    arrivalNextDay: {
      value: arrivalNextDay(arr.value),
      layer: arr.layer,
      raw: arr.raw,
    },
    airline,
    operatedBy,
    stops: {
      value: parseStops(stopsRaw.value),
      layer: stopsRaw.layer,
      raw: stopsRaw.raw,
    },
    connectionAirports: {
      value: parseConnections(connRaw.value),
      layer: connRaw.layer,
      raw: connRaw.raw,
    },
    duration,
    price: { value: amount, layer: priceRaw.layer, raw: priceRaw.raw },
    currency: { value: currency, layer: priceRaw.layer, raw: priceRaw.raw },
    flightNumber,
    aircraft,
    expanded,
  };
}

export interface ParseOptions {
  /** When true (default for state=results fixtures), zero cards → EXTRACTION_FAILURE */
  expectResults?: boolean;
  fixturePath?: string;
}

export function parseGoogleFlightsHtml(
  html: string,
  options: ParseOptions = {},
): ParseGoogleFlightsResult {
  const expectResults = options.expectResults ?? true;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const layerBreakdown: ParseGoogleFlightsResult['layerBreakdown'] = {};

  const search = extractSearch(doc);
  tally(layerBreakdown, 'origin', search.origin.layer);
  tally(layerBreakdown, 'destination', search.destination.layer);
  tally(layerBreakdown, 'departureDate', search.departureDate.layer);

  const { els: cards, layer: cardLayer } = queryAllLayer(doc, GF_SELECTORS.results.card);
  if (cardLayer) tally(layerBreakdown, 'card', cardLayer);

  const itineraries = cards.map((c) => {
    const card = extractCard(c);
    for (const [k, v] of Object.entries(card)) {
      if (v && typeof v === 'object' && 'layer' in v) {
        tally(layerBreakdown, k, (v as FieldExtraction).layer);
      }
    }
    return card;
  });

  let status: ExtractionStatus = 'ok';
  let message = `Extracted ${itineraries.length} itinerary card(s)`;

  if (expectResults && itineraries.length === 0) {
    status = 'EXTRACTION_FAILURE';
    message = 'EXTRACTION_FAILURE: fixture expected results but zero itineraries were extractable';
  } else if (!expectResults && itineraries.length === 0) {
    status = 'NO_RESULTS_PAGE';
    message = 'No itinerary cards (empty/error page as expected)';
  }

  return {
    status,
    message,
    search,
    itineraries,
    layerBreakdown,
    fixturePath: options.fixturePath,
    expectResults,
  };
}

/** Map first extracted card into API-shaped host itinerary fields (local times). */
export function toHostItineraryPayload(
  parsed: ParseGoogleFlightsResult,
  cardIndex = 0,
): Record<string, unknown> | null {
  const card = parsed.itineraries[cardIndex];
  if (!card) return null;
  const origin = String(parsed.search.origin.value ?? 'JFK');
  const destination = String(parsed.search.destination.value ?? 'LAX');
  const dateRaw = String(parsed.search.departureDate.value ?? '2026-09-01');
  const dateMatch = dateRaw.match(/\d{4}-\d{2}-\d{2}/);
  const date = dateMatch?.[0] ?? '2026-09-01';

  const parseClock = (label: string | null, fallback: string) => {
    if (!label) return fallback;
    const m = label.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!m) return fallback;
    let h = Number(m[1]);
    const min = m[2];
    const ap = m[3]?.toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${min}:00`;
  };

  const depClock = parseClock(card.departureTime.value, '14:00:00');
  let arrDate = date;
  if (card.arrivalNextDay.value) {
    const d = new Date(`${date}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    arrDate = d.toISOString().slice(0, 10);
  }
  const arrClock = parseClock(card.arrivalTime.value, '17:00:00');

  const flightRaw = card.flightNumber.value ?? '';
  const flightNumber =
    flightRaw
      .replace(/flight\s*number\s*/i, '')
      .match(/[A-Z]{1,3}\s*\d+/i)?.[0]
      ?.replace(/\s+/g, '')
      .toUpperCase() ?? null;

  const airlineText = (card.operatedBy.value || card.airline.value || '')
    .replace(/airline:?/i, '')
    .replace(/operated by:?/i, '')
    .trim();
  const carrier =
    airlineText.match(/\b([A-Z]{2})\b/)?.[1] ??
    (airlineText.toLowerCase().includes('delta') ? 'DL' : 'XX');

  const stops = card.stops.value ?? 0;
  const segments =
    stops === 0
      ? [
          {
            origin,
            destination,
            dep_local: `${date}T${depClock}`,
            arr_local: `${arrDate}T${arrClock}`,
            marketing_carrier: carrier,
            operating_carrier: carrier,
            flight_number: flightNumber,
          },
        ]
      : [
          {
            origin,
            destination: card.connectionAirports.value[0] ?? 'CLT',
            dep_local: `${date}T${depClock}`,
            arr_local: `${date}T${depClock}`,
            marketing_carrier: carrier,
            operating_carrier: carrier,
            flight_number: flightNumber,
          },
          {
            origin: card.connectionAirports.value[0] ?? 'CLT',
            destination,
            dep_local: `${date}T${depClock}`,
            arr_local: `${arrDate}T${arrClock}`,
            marketing_carrier: carrier,
            operating_carrier: carrier,
            flight_number: flightNumber,
          },
        ];

  return {
    cabin: 'economy',
    stops,
    passenger_count: 1,
    host_id: 'gf-fixture-parse',
    segments,
  };
}
