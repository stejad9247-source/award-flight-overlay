/**
 * Isolated Google Flights selector / anchor config.
 * Parsing logic must import from here — no selector literals elsewhere.
 *
 * Layer order (per field): aria → structural → className (last resort).
 * Class-name entries are FRAGILITY risks (obfuscated GF CSS modules).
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

export const GF_SELECTORS = {
  searchContext: {
    originInput: {
      aria: 'input[aria-label*="Where from" i], input[aria-label*="From" i]',
      structural: '[data-afo-search] [data-afo-origin]',
      className: undefined,
      fragility: 'low',
      notes: 'Aria-label on origin combobox/input',
    } satisfies LayeredSelector,
    destinationInput: {
      aria: 'input[aria-label*="Where to" i], input[aria-label*="To" i]',
      structural: '[data-afo-search] [data-afo-destination]',
      className: undefined,
      fragility: 'low',
      notes: 'Aria-label on destination combobox/input',
    } satisfies LayeredSelector,
    departureDate: {
      aria: '[aria-label*="Departure" i][aria-label*="date" i], input[aria-label*="Departure" i]',
      structural: '[data-afo-search] [data-afo-depart-date]',
      className: undefined,
      fragility: 'medium',
      notes: 'Date controls vary between chip and input',
    } satisfies LayeredSelector,
  },
  results: {
    list: {
      aria: '[role="list"][aria-label*="Flight" i], [role="region"][aria-label*="Flight" i] [role="list"]',
      structural: '[data-afo-results] [role="list"]',
      className: '.afoFragList',
      fragility: 'high',
      notes: 'Class name is synthetic stand-in for obfuscated GF list class',
    } satisfies LayeredSelector,
    card: {
      aria: '[role="listitem"]',
      structural: '[data-afo-results] [data-afo-flight-card]',
      className: '.afoFragCard',
      fragility: 'high',
      notes: 'Card wrapper; className last resort',
    } satisfies LayeredSelector,
  },
  card: {
    departureTime: {
      aria: '[aria-label*="Departure time" i], [aria-label*="Leaves at" i]',
      structural: '[data-afo-dep-time]',
      className: '.afoFragDep',
      fragility: 'medium',
      notes: 'Prefer aria-label text content',
    } satisfies LayeredSelector,
    arrivalTime: {
      aria: '[aria-label*="Arrival time" i], [aria-label*="Arrives at" i]',
      structural: '[data-afo-arr-time]',
      className: '.afoFragArr',
      fragility: 'medium',
      notes: 'May include +1 day in aria-label',
    } satisfies LayeredSelector,
    airline: {
      aria: '[aria-label*="Airline" i], [aria-label*="operated by" i]',
      structural: '[data-afo-airline]',
      className: '.afoFragAirline',
      fragility: 'medium',
      notes: 'Collapsed cards often show marketing airline only',
    } satisfies LayeredSelector,
    stops: {
      aria: '[aria-label*="stop" i], [aria-label*="Nonstop" i]',
      structural: '[data-afo-stops]',
      className: '.afoFragStops',
      fragility: 'medium',
      notes: 'Nonstop vs N stops; connections may be separate',
    } satisfies LayeredSelector,
    connections: {
      aria: '[aria-label*="Connect in" i], [aria-label*="Layover" i]',
      structural: '[data-afo-connections]',
      className: undefined,
      fragility: 'medium',
      notes: 'Connection airports when shown',
    } satisfies LayeredSelector,
    duration: {
      aria: '[aria-label*="Total duration" i], [aria-label*="Duration" i]',
      structural: '[data-afo-duration]',
      className: '.afoFragDuration',
      fragility: 'medium',
      notes: 'Usually total trip duration',
    } satisfies LayeredSelector,
    price: {
      aria: '[aria-label*="price" i], [aria-label*="dollars" i]',
      structural: '[data-afo-price]',
      className: '.afoFragPrice',
      fragility: 'medium',
      notes: 'Cash price; currency often in aria or symbol',
    } satisfies LayeredSelector,
    flightNumber: {
      aria: '[aria-label*="Flight" i][aria-label*="number" i]',
      structural: '[data-afo-flight-number]',
      className: '.afoFragFlightNo',
      fragility: 'high',
      notes: 'Typically EXPANDED state only on real GF',
    } satisfies LayeredSelector,
    aircraft: {
      aria: '[aria-label*="Aircraft" i], [aria-label*="plane" i]',
      structural: '[data-afo-aircraft]',
      className: undefined,
      fragility: 'high',
      notes: 'Typically EXPANDED state only',
    } satisfies LayeredSelector,
    operatedBy: {
      aria: '[aria-label*="Operated by" i]',
      structural: '[data-afo-operated-by]',
      className: undefined,
      fragility: 'medium',
      notes: 'Codeshare operating carrier text',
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

/** Synthetic obfuscated-class tokens used only as last-resort demos */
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
] as const;
