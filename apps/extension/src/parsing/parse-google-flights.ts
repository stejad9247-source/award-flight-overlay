/**
 * Fixture-only Google Flights HTML parser (risk-spike).
 * No network. No content-script injection. Selectors only from config module.
 *
 * Real GF (2026-08-09): prefer aria-labels; parse expanded flight#/aircraft from
 * visible text; className (e.g. li.pIav2d) is last resort only.
 */

import {
  GF_DOM,
  GF_SELECTORS,
  type LayeredSelector,
  type SelectorLayer,
} from './google-flights-selectors';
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
  if (!el) return '';
  const parts: string[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === Node.ELEMENT_NODE) {
      const e = n as Element;
      if (e.hasAttribute(GF_DOM.overlayBadgeAttr) || e.id === GF_DOM.overlayOfflineId) return;
      for (const child of e.childNodes) walk(child);
      return;
    }
    if (n.nodeType === Node.TEXT_NODE) parts.push(n.textContent ?? '');
  };
  walk(el);
  return parts.join('').replace(/\s+/g, ' ').trim();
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

/** Walk up to the result-card `li` (or the node itself). */
function cardRootFrom(el: Element): Element {
  let cur: Element | null = el;
  while (cur) {
    if (cur.tagName === 'LI') return cur;
    if (cur.hasAttribute('data-afo-flight-card')) return cur;
    if (cur.getAttribute('role') === 'listitem') return cur;
    cur = cur.parentElement;
  }
  return el;
}

/**
 * Discover itinerary cards.
 * Real GF: aria summary nodes → unique ancestor `li`.
 * Synthetic: role=listitem / data-afo hooks.
 * Last resort: obfuscated li.pIav2d.
 */
function findCards(doc: Document): { cards: Element[]; layer: SelectorLayer | null } {
  const summary = queryAllLayer(doc, GF_SELECTORS.results.cardSummary);
  if (summary.layer === 'aria' && summary.els.length) {
    const seen = new Set<Element>();
    const cards: Element[] = [];
    for (const el of summary.els) {
      const label = ariaOf(el);
      // Skip filter/chrome; require itinerary wording
      if (!/leaves|select flight|nonstop|stop flight/i.test(label)) continue;
      const root = cardRootFrom(el);
      if (seen.has(root)) continue;
      seen.add(root);
      cards.push(root);
    }
    if (cards.length) return { cards, layer: 'aria' };
  }

  if (summary.layer === 'structural' && summary.els.length) {
    return { cards: summary.els, layer: 'structural' };
  }

  const classHit = queryAllLayer(doc, {
    ...GF_SELECTORS.results.card,
    aria: undefined,
    structural: undefined,
  });
  if (classHit.els.length) {
    const cards = classHit.els.filter((el) =>
      [...el.querySelectorAll(GF_DOM.anyAriaLabel)].some(
        (n) => /^From /i.test(ariaOf(n)) && /dollar/i.test(ariaOf(n)),
      ),
    );
    if (cards.length) return { cards, layer: 'className' };
  }

  return { cards: [], layer: null };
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
  // Prefer "From N US dollars" / "N US dollars" over other numbers in the blob
  const from = raw.match(/(?:From\s+)?(\d+(?:\.\d+)?)\s*US\s*dollars/i);
  if (from) return { amount: Number(from[1]), currency: 'USD' };
  const m = raw.replace(/,/g, '').match(/\$?\s*(\d+(?:\.\d+)?)/);
  return { amount: m ? Number(m[1]) : null, currency };
}

function parseAirlineFromSummary(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.match(/flight with\s+(.+?)(?:\.\s*Operated by|\.\s*Leaves|$)/i);
  if (m) return m[1].trim();
  const syn = raw.match(/Airline\s*:?\s*(.+)$/i);
  return syn?.[1]?.trim() ?? null;
}

function parseOperatedBy(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.match(/Operated by\s+(.+?)(?:\.\s*Leaves|\.|$)/i);
  return m?.[1]?.trim() ?? null;
}

function parseConnections(raw: string | null): string[] {
  if (!raw) return [];
  // Synthetic: "Connect in CLT"
  const codes = raw.toUpperCase().match(/\b[A-Z]{3}\b/g);
  if (codes?.length) return codes;
  // Real: "layover at Chicago O'Hare International Airport in Chicago."
  // IATA often absent from aria — leave empty; caller may fill from text.
  return [];
}

function connectionCodesFromCardText(
  card: Element,
  origin: string | null,
  dest: string | null,
): string[] {
  const text = textOf(card);
  const codes = text.toUpperCase().match(/\b[A-Z]{3}\b/g) ?? [];
  const skip = new Set(
    ['USD', 'CO2', 'AM', 'PM', 'HR', 'MIN', 'KG', 'SELECT', 'FLIGHT', origin, dest]
      .filter(Boolean)
      .map((s) => String(s).toUpperCase()),
  );
  // Prefer codes that appear near layover wording
  const layoverChunk = text.match(/layover[\s\S]{0,80}/i)?.[0] ?? '';
  const near = (layoverChunk.toUpperCase().match(/\b[A-Z]{3}\b/g) ?? []).filter(
    (c) => !skip.has(c),
  );
  if (near.length) return [...new Set(near)];
  // Collapsed cards often show "ORD" after layover duration
  const afterStop = text.match(/\d+\s*stop.{0,40}?\b([A-Z]{3})\b/i);
  if (afterStop) {
    const c = afterStop[1].toUpperCase();
    if (!skip.has(c)) return [c];
  }
  return [...new Set(codes.filter((c) => !skip.has(c)))].slice(0, 3);
}

function arrivalNextDay(
  raw: string | null,
  cardText = '',
  summaryText: string | null = null,
): boolean {
  if (raw && /\+\s*1\b|next day|arrives next/i.test(raw)) return true;
  if (/\+\s*1\b/.test(cardText)) return true;
  // Real GF: "Arrival time: 12:58 AM on Wednesday, September 9."
  if (raw && /Arrival time:.*\bon\s+\w+day,/i.test(raw)) return true;
  if (summaryText) {
    const m = summaryText.match(/Leaves .+ on (\w+day).+arrives .+ on (\w+day)/i);
    if (m && m[1].toLowerCase() !== m[2].toLowerCase()) return true;
  }
  return false;
}

const NON_IATA = new Set([
  'FROM',
  'THE',
  'AND',
  'FOR',
  'ARE',
  'NOT',
  'YOU',
  'WAS',
  'HAS',
  'HAD',
  'BUT',
  'ALL',
  'ANY',
  'FEW',
  'OUT',
  'OFF',
  'OWN',
  'TOO',
  'CAN',
  'HER',
  'HIS',
  'ITS',
  'OUR',
  'DAY',
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
  'SUN',
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
  'USD',
  'EUR',
  'GBP',
  'MIN',
  'HRS',
  'HR',
]);

/** Extract IATA from "Where from? City CODE" or bare CODE / City (CODE). */
function airportCode(v: string | null): string | null {
  if (!v) return null;
  const upper = v.toUpperCase().trim();
  if (/^[A-Z]{3}$/.test(upper) && !NON_IATA.has(upper)) return upper;
  const paren = upper.match(/\(([A-Z]{3})\)/);
  if (paren && !NON_IATA.has(paren[1])) return paren[1];
  // "Where from? Baltimore BWI" — code is the trailing token after the label
  const labeled = upper.match(/WHERE (?:FROM|TO)\??\s+(.+)$/);
  if (labeled) {
    const tail = labeled[1].trim().match(/\b([A-Z]{3})$/);
    if (tail && !NON_IATA.has(tail[1])) return tail[1];
    // Metro / city-only (e.g. "NEW YORK") — return display text, not a fake IATA
    return labeled[1].trim().replace(/\s+/g, ' ');
  }
  const cleaned = v.replace(/^Where (?:from|to)\??\s*/i, '').trim();
  return cleaned || v;
}

function normalizeDepartureDate(raw: string | null): string | null {
  if (!raw) return null;
  const iso = raw.match(/\d{4}-\d{2}-\d{2}/);
  if (iso) return iso[0];
  return raw;
}

function extractClock(label: string | null): string | null {
  if (!label) return null;
  const m = label.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  return m ? `${m[1]}:${m[2]} ${m[3].toUpperCase()}` : null;
}

/** Expanded-only: "American AA 788Economy…" / "Frontier F9 3787Economy" */
function parseFlightNumberFromText(cardText: string): string | null {
  const m = cardText.match(
    /\b([A-Z]{1,2}\d?|[A-Z]{3})\s(\d{1,4})(?=Economy|Business|First|Premium)/,
  );
  if (!m) return null;
  return `${m[1]}${m[2]}`.toUpperCase();
}

function parseAircraftFromText(cardText: string): string | null {
  // Real GF order: "F9 3787EconomyAirbus A320neoF9 3787"
  const afterCabin = cardText.match(
    /(?:Economy|Business|First|Premium)\s*((?:Airbus|Boeing|Embraer|Bombardier)\s+[A-Za-z0-9][A-Za-z0-9\s-]{0,40}?)(?=[A-Z]{1,2}\d?\s?\d{1,4}|$)/,
  );
  if (afterCabin) return afterCabin[1].replace(/\s+/g, ' ').trim();
  const anywhere = cardText.match(
    /\b((?:Airbus|Boeing|Embraer|Bombardier)\s+[A-Za-z0-9][A-Za-z0-9\s-]{0,30}?)(?=[A-Z]{1,2}\d?\s*\d{1,4}|$)/,
  );
  return anywhere?.[1]?.replace(/\s+/g, ' ').trim() ?? null;
}

function isExpandedCard(card: Element): boolean {
  if (card.getAttribute('aria-expanded') === 'true') return true;
  if (card.hasAttribute('data-afo-expanded')) return true;
  // Real GF expanded itinerary: per-leg travel time + carrier/flight/cabin blob.
  // Carrier codes may be alphanumeric (F9, B6).
  const text = textOf(card);
  return /Travel time:/i.test(text) && /\b(?:[A-Z]{1,2}\d?|[A-Z]{3})\s\d{1,4}Economy/i.test(text);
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

function searchFieldRaw(el: Element): string {
  const aria = ariaOf(el);
  const val = (el as HTMLInputElement).value || textOf(el);
  // Real GF: aria has "Where from? City CODE"; synthetic: aria label + value=CODE
  if (aria && /\b[A-Z]{3}\b/.test(aria) && !/^Where (?:from|to)\??$/i.test(aria)) {
    return aria;
  }
  return val || aria;
}

function extractSearch(doc: Document): ExtractedSearchContext {
  const origin = fieldFrom(doc, GF_SELECTORS.searchContext.originInput, searchFieldRaw);
  const destination = fieldFrom(doc, GF_SELECTORS.searchContext.destinationInput, searchFieldRaw);

  // Prefer ISO date from "Track prices … departing YYYY-MM-DD" over the Departure chip.
  let departureDate = fieldFrom(
    doc,
    GF_SELECTORS.searchContext.departureDateIso,
    (el) => ariaOf(el) || textOf(el),
  );
  if (!normalizeDepartureDate(departureDate.value)?.match(/^\d{4}-\d{2}-\d{2}$/)) {
    departureDate = fieldFrom(
      doc,
      GF_SELECTORS.searchContext.departureDate,
      (el) => ariaOf(el) || (el as HTMLInputElement).value || textOf(el),
    );
  }

  const returnDate = fieldFrom(
    doc,
    GF_SELECTORS.searchContext.returnDateInput,
    (el) => (el as HTMLInputElement).value || ariaOf(el) || textOf(el),
  );

  return {
    origin: { ...origin, value: airportCode(origin.value) },
    destination: { ...destination, value: airportCode(destination.value) },
    departureDate: {
      ...departureDate,
      value: normalizeDepartureDate(departureDate.value),
    },
    returnDate: {
      ...returnDate,
      value: normalizeDepartureDate(returnDate.value),
    },
  };
}

function extractCard(
  card: Element,
  searchOrigin: string | null,
  searchDest: string | null,
): ExtractedFlightCard {
  const expanded = isExpandedCard(card);

  const summary = fieldFrom(card, GF_SELECTORS.card.itinerarySummary, (el) => ariaOf(el));
  const summaryText = summary.value;

  let dep = fieldFrom(card, GF_SELECTORS.card.departureTime, (el) => ariaOf(el) || textOf(el));
  let arr = fieldFrom(card, GF_SELECTORS.card.arrivalTime, (el) => ariaOf(el) || textOf(el));
  // Prefer dedicated time labels; fall back to "Leaves … at" (never first clock in the From-blob)
  if (!dep.value && summaryText) {
    const leaves = summaryText.match(/Leaves .+? at (\d{1,2}:\d{2}\s*[AP]\.?M\.?)/i);
    if (leaves) dep = { value: `Departure time: ${leaves[1]}.`, layer: 'aria', raw: summaryText };
  }
  if (!arr.value && summaryText) {
    const arrives = summaryText.match(/arrives .+? at (\d{1,2}:\d{2}\s*[AP]M)/i);
    if (arrives) arr = { value: `Arrival time: ${arrives[1]}.`, layer: 'aria', raw: summaryText };
  }

  let airline = fieldFrom(card, GF_SELECTORS.card.airline, (el) => ariaOf(el) || textOf(el));
  const airlineParsed = parseAirlineFromSummary(airline.value || summaryText);
  if (airlineParsed) {
    airline = {
      value: airlineParsed,
      layer: airline.layer ?? summary.layer ?? 'aria',
      raw: airline.raw ?? summaryText,
    };
  }

  let operatedBy = fieldFrom(card, GF_SELECTORS.card.operatedBy, (el) => ariaOf(el) || textOf(el));
  if (!operatedBy.value) {
    const op = parseOperatedBy(summaryText);
    if (op) operatedBy = { value: op, layer: 'aria', raw: summaryText };
  } else {
    const op = parseOperatedBy(operatedBy.value) ?? operatedBy.value;
    operatedBy = { ...operatedBy, value: op };
  }

  let stopsRaw = fieldFrom(card, GF_SELECTORS.card.stops, (el) => ariaOf(el) || textOf(el));
  // Prefer compact "N stop flight." / "Nonstop flight." over the long summary
  if (stopsRaw.value && /From\s+\d+/i.test(stopsRaw.value) && stopsRaw.layer === 'aria') {
    const compact = [...card.querySelectorAll(GF_DOM.anyAriaLabel)]
      .map(ariaOf)
      .find((l) => /^(Nonstop flight\.|\d+\s+stop flight\.)/i.test(l));
    if (compact) stopsRaw = { value: compact, layer: 'aria', raw: compact };
  }
  if (!stopsRaw.value && summaryText) {
    stopsRaw = { value: summaryText, layer: 'aria', raw: summaryText };
  }

  const connRaw = fieldFrom(card, GF_SELECTORS.card.connections, (el) => ariaOf(el) || textOf(el));
  let connCodes = parseConnections(connRaw.value);
  if (!connCodes.length) {
    connCodes = connectionCodesFromCardText(card, searchOrigin, searchDest);
  }

  let duration = fieldFrom(card, GF_SELECTORS.card.duration, (el) => ariaOf(el) || textOf(el));
  if (!duration.value && summaryText) {
    const d = summaryText.match(/Total duration\s+([^.]+)/i);
    if (d) duration = { value: d[0], layer: 'aria', raw: summaryText };
  }

  let priceRaw = fieldFrom(card, GF_SELECTORS.card.price, (el) => ariaOf(el) || textOf(el));
  // Prefer short "N US dollars" when summary matched first
  if (priceRaw.value && /^From /i.test(priceRaw.value)) {
    const short = [...card.querySelectorAll(GF_DOM.anyAriaLabel)]
      .map(ariaOf)
      .find((l) => /^\d+\s*US\s*dollars$/i.test(l));
    if (short) priceRaw = { value: short, layer: 'aria', raw: short };
  }
  if (!priceRaw.value && summaryText) {
    priceRaw = { value: summaryText, layer: 'aria', raw: summaryText };
  }
  const { amount, currency } = parsePrice(priceRaw.value);

  let flightNumber = fieldFrom(
    card,
    GF_SELECTORS.card.flightNumber,
    (el) => ariaOf(el) || textOf(el),
  );
  let aircraft = fieldFrom(card, GF_SELECTORS.card.aircraft, (el) => ariaOf(el) || textOf(el));

  // Real GF: flight# / aircraft are visible text in expanded cards only
  if (expanded && (!flightNumber.value || !aircraft.value)) {
    const cardText = textOf(card);
    if (!flightNumber.value) {
      const fn = parseFlightNumberFromText(cardText);
      if (fn) flightNumber = { value: fn, layer: 'structural', raw: fn };
    }
    if (!aircraft.value) {
      const ac = parseAircraftFromText(cardText);
      if (ac) aircraft = { value: ac, layer: 'structural', raw: ac };
    }
  }
  // Collapsed cards must not leak expanded-only fields
  if (!expanded) {
    if (!flightNumber.layer || flightNumber.layer === 'structural') {
      flightNumber = { value: null, layer: null, raw: null };
    }
    if (!aircraft.layer || aircraft.layer === 'structural') {
      aircraft = { value: null, layer: null, raw: null };
    }
  }

  const nextDay = arrivalNextDay(arr.value, textOf(card), summaryText);

  return {
    departureTime: {
      ...dep,
      value: extractClock(dep.value) ?? dep.value,
    },
    arrivalTime: {
      ...arr,
      value: extractClock(arr.value) ?? arr.value,
    },
    arrivalNextDay: {
      value: Boolean(nextDay),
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
      value: connCodes,
      layer: connRaw.layer ?? (connCodes.length ? 'structural' : null),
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

export function parseGoogleFlightsDocument(
  doc: Document,
  options: ParseOptions = {},
): ParseGoogleFlightsResult & { cardElements: Element[] } {
  const expectResults = options.expectResults ?? true;
  const layerBreakdown: ParseGoogleFlightsResult['layerBreakdown'] = {};

  const search = extractSearch(doc);
  tally(layerBreakdown, 'origin', search.origin.layer);
  tally(layerBreakdown, 'destination', search.destination.layer);
  tally(layerBreakdown, 'departureDate', search.departureDate.layer);
  tally(layerBreakdown, 'returnDate', search.returnDate.layer);

  const { cards, layer: cardLayer } = findCards(doc);
  if (cardLayer) tally(layerBreakdown, 'card', cardLayer);

  const originCode = search.origin.value;
  const destCode = search.destination.value;

  const itineraries = cards.map((c) => {
    const card = extractCard(c, originCode, destCode);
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
    cardElements: cards,
  };
}

export function parseGoogleFlightsHtml(
  html: string,
  options: ParseOptions = {},
): ParseGoogleFlightsResult {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const { cardElements: _cards, ...result } = parseGoogleFlightsDocument(doc, options);
  return result;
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

  const AIRLINE_IATA: Record<string, string> = {
    delta: 'DL',
    american: 'AA',
    united: 'UA',
    alaska: 'AS',
    jetblue: 'B6',
    frontier: 'F9',
    spirit: 'NK',
    southwest: 'WN',
    westjet: 'WS',
    'air canada': 'AC',
    jal: 'JL',
    ana: 'NH',
  };
  let carrier = airlineText.match(/\b([A-Z]{2})\b/)?.[1] ?? null;
  if (!carrier) {
    const key = airlineText.toLowerCase();
    carrier =
      Object.entries(AIRLINE_IATA).find(([name]) => key.includes(name))?.[1] ??
      (flightNumber ? flightNumber.slice(0, 2) : 'XX');
  }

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
            destination: card.connectionAirports.value[0] ?? 'XXX',
            dep_local: `${date}T${depClock}`,
            arr_local: `${date}T${depClock}`,
            marketing_carrier: carrier,
            operating_carrier: carrier,
            flight_number: flightNumber,
          },
          {
            origin: card.connectionAirports.value[0] ?? 'XXX',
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
