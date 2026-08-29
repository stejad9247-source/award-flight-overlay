/**
 * Isolated Google Flights selector / anchor config.
 * Parsing logic must import from here — no selector literals elsewhere.
 *
 * Layer order (per field): aria → structural → className (last resort).
 * Class-name entries are FRAGILITY risks (obfuscated GF CSS modules).
 *
 * Real GF (2026-08-09 captures): cards are `li` under `[role="list"]` without
 * `role="listitem"`. Collapsed fields live in rich aria-labels; flight numbers
 * and aircraft appear as visible text only when a card is expanded.
 */

export type SelectorLayer = 'aria' | 'structural' | 'className';

export interface LayeredSelector {
  /** Prefer stable accessibility attributes */
  aria?: string;
  /** Landmark / relative DOM position (incl. test hooks for synthetic fixtures) */
  structural?: string;
  /** Obfuscated GF class — last resort only */
  className?: string;
  /** Fragility note shown in spike reports */
  fragility: 'low' | 'medium' | 'high';
  notes: string;
}

/** Generic DOM hooks used by the parser (keep literals out of parse-*.ts). */
export const GF_DOM = {
  anyAriaLabel: '[aria-label]',
  overlayBadgeAttr: 'data-afo-badge',
  overlayOfflineId: 'afo-api-offline',
} as const;

export const GF_SELECTORS = {
  searchContext: {
    originInput: {
      aria: 'input[aria-label*="Where from" i]',
      structural: '[data-afo-search] [data-afo-origin]',
      className: undefined,
      fragility: 'low',
      notes: 'Aria often "Where from? City CODE"; avoid bare "From" (matches Washington)',
    } satisfies LayeredSelector,
    destinationInput: {
      aria: 'input[aria-label*="Where to" i]',
      structural: '[data-afo-search] [data-afo-destination]',
      className: undefined,
      fragility: 'low',
      notes: 'Aria often "Where to? City CODE"; avoid bare "To" (matches Washington)',
    } satisfies LayeredSelector,
    departureDate: {
      aria: '[aria-label*="Track prices" i][aria-label*="departing" i], [aria-label*="Departure" i][aria-label*="date" i], input[aria-label*="Departure" i]',
      structural: '[data-afo-search] [data-afo-depart-date]',
      className: undefined,
      fragility: 'medium',
      notes: 'Prefer Track prices … departing YYYY-MM-DD; else Departure chip',
    } satisfies LayeredSelector,
    departureDateIso: {
      aria: '[aria-label*="Track prices" i][aria-label*="departing" i]',
      structural: undefined,
      className: undefined,
      fragility: 'medium',
      notes: 'ISO date embedded in Track prices aria-label',
    } satisfies LayeredSelector,
    returnDateInput: {
      aria: 'input[aria-label*="Return" i]',
      structural: '[data-afo-search] [data-afo-return-date]',
      className: undefined,
      fragility: 'medium',
      notes: 'Present with a value only on round-trip searches',
    } satisfies LayeredSelector,
    tripType: {
      aria: '[aria-label*="Change ticket type" i], [aria-label*="trip type" i]',
      structural: '[data-afo-search] [data-afo-trip-type]',
      className: undefined,
      fragility: 'medium',
      notes: 'Selected trip type is the control value/text, not free page text',
    } satisfies LayeredSelector,
  },
  results: {
    list: {
      aria: '[role="list"][aria-label*="Flight" i], [role="region"][aria-label*="Flight" i] [role="list"]',
      structural: '[data-afo-results] [role="list"], [role="list"]',
      className: '.afoFragList',
      fragility: 'high',
      notes: 'Real GF result lists often lack aria-label; structural role=list',
    } satisfies LayeredSelector,
    /**
     * Card discovery (real GF): an element whose aria-label starts with
     * "From <price> … dollars" and mentions Select flight / Leaves.
     * Synthetic still uses role=listitem / data-afo-flight-card.
     */
    cardSummary: {
      aria: '[aria-label^="From "][aria-label*="dollar" i]',
      structural: '[data-afo-results] [data-afo-flight-card], [role="listitem"]',
      className: 'li.pIav2d',
      fragility: 'high',
      notes: 'li.pIav2d observed 2026-08-09 — obfuscated, last resort only',
    } satisfies LayeredSelector,
    card: {
      aria: '[aria-label^="From "][aria-label*="dollar" i]',
      structural: '[data-afo-results] [data-afo-flight-card], [role="listitem"]',
      className: 'li.pIav2d',
      fragility: 'high',
      notes: 'Card wrapper; real GF uses plain li under role=list',
    } satisfies LayeredSelector,
  },
  card: {
    itinerarySummary: {
      aria: '[aria-label^="From "][aria-label*="dollar" i]',
      structural: undefined,
      className: undefined,
      fragility: 'medium',
      notes: 'Primary real-GF collapsed summary blob (price/airline/times/stops/duration)',
    } satisfies LayeredSelector,
    departureTime: {
      aria: '[aria-label^="Departure time" i]',
      structural: '[data-afo-dep-time]',
      className: '.afoFragDep',
      fragility: 'medium',
      notes: 'Prefix-only — summary "Leaves … at" is parsed from the From-blob, not this selector',
    } satisfies LayeredSelector,
    arrivalTime: {
      aria: '[aria-label^="Arrival time" i]',
      structural: '[data-afo-arr-time]',
      className: '.afoFragArr',
      fragility: 'medium',
      notes: 'Prefix-only — summary also contains "arrives at" and would steal the match',
    } satisfies LayeredSelector,
    airline: {
      aria: '[aria-label*="Airline" i], [aria-label*="flight with" i], [aria-label*="operated by" i]',
      structural: '[data-afo-airline]',
      className: '.afoFragAirline',
      fragility: 'medium',
      notes: 'Real GF airline is inside summary ("flight with American")',
    } satisfies LayeredSelector,
    stops: {
      aria: '[aria-label*="Nonstop flight" i], [aria-label*="stop flight" i], [aria-label*="Nonstop" i], [aria-label$="stop" i], [aria-label*=" stop" i]',
      structural: '[data-afo-stops]',
      className: '.afoFragStops',
      fragility: 'medium',
      notes: 'Prefer "Nonstop flight." / "N stop flight." over filter chips',
    } satisfies LayeredSelector,
    connections: {
      aria: '[aria-label*="Layover" i], [aria-label*="Connect in" i]',
      structural: '[data-afo-connections]',
      className: undefined,
      fragility: 'medium',
      notes: 'Layover aria names city/airport; IATA often only in visible text',
    } satisfies LayeredSelector,
    duration: {
      aria: '[aria-label^="Total duration" i], [aria-label*="Total duration" i]',
      structural: '[data-afo-duration]',
      className: '.afoFragDuration',
      fragility: 'medium',
      notes: 'Prefer compact Total duration label over summary blob',
    } satisfies LayeredSelector,
    price: {
      aria: '[aria-label$="US dollars" i], [aria-label^="From "][aria-label*="dollar" i], [aria-label*="price" i]',
      structural: '[data-afo-price]',
      className: '.afoFragPrice',
      fragility: 'medium',
      notes: 'Prefer short "N US dollars" over From-summary',
    } satisfies LayeredSelector,
    flightNumber: {
      aria: '[aria-label*="Flight" i][aria-label*="number" i]',
      structural: '[data-afo-flight-number]',
      className: '.afoFragFlightNo',
      fragility: 'high',
      notes: 'Real GF: no aria — parse expanded visible text (XX NNNNEconomy)',
    } satisfies LayeredSelector,
    aircraft: {
      aria: '[aria-label*="Aircraft" i], [aria-label*="plane" i]',
      structural: '[data-afo-aircraft]',
      className: undefined,
      fragility: 'high',
      notes: 'Real GF: no aria — parse expanded visible text (Boeing/Airbus…)',
    } satisfies LayeredSelector,
    operatedBy: {
      aria: '[aria-label*="Operated by" i]',
      structural: '[data-afo-operated-by]',
      className: undefined,
      fragility: 'medium',
      notes: 'Codeshare operating carrier text inside summary aria',
    } satisfies LayeredSelector,
    expandedMarker: {
      aria: '[aria-expanded="true"]',
      structural: '[data-afo-expanded]',
      className: undefined,
      fragility: 'medium',
      notes: 'Expanded card marker; flight number/aircraft usually inside',
    } satisfies LayeredSelector,
  },
} as const;

/** Synthetic + observed real obfuscated-class tokens (last-resort demos) */
export const GF_CLASSNAME_FRAGILITY_REGISTER = [
  {
    token: '.afoFragList',
    standsInFor: 'obfuscated GF results list class',
    risk: 'high',
  },
  {
    token: '.afoFragCard',
    standsInFor: 'obfuscated GF result card class',
    risk: 'high',
  },
  {
    token: '.afoFragDep',
    standsInFor: 'obfuscated departure time class',
    risk: 'high',
  },
  {
    token: 'li.pIav2d',
    standsInFor: 'real GF result card li class (observed 2026-08-09)',
    risk: 'high',
  },
] as const;
