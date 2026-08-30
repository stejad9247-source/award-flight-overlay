import type { SelectorLayer } from './google-flights-selectors';

export type ExtractionStatus = 'ok' | 'EXTRACTION_FAILURE' | 'NO_RESULTS_PAGE';

export interface FieldExtraction<T = string | null> {
  value: T;
  layer: SelectorLayer | null;
  raw?: string | null;
}

export interface ExtractedSearchContext {
  origin: FieldExtraction;
  destination: FieldExtraction;
  departureDate: FieldExtraction;
  returnDate: FieldExtraction;
}

export interface ExtractedFlightCard {
  departureTime: FieldExtraction;
  arrivalTime: FieldExtraction;
  arrivalNextDay: FieldExtraction<boolean>;
  airline: FieldExtraction;
  operatedBy: FieldExtraction;
  stops: FieldExtraction<number | null>;
  connectionAirports: FieldExtraction<string[]>;
  duration: FieldExtraction;
  price: FieldExtraction<number | null>;
  currency: FieldExtraction;
  flightNumber: FieldExtraction;
  aircraft: FieldExtraction;
  expanded: boolean;
}

export interface ParseGoogleFlightsResult {
  status: ExtractionStatus;
  message: string;
  search: ExtractedSearchContext;
  itineraries: ExtractedFlightCard[];
  /** Per-field layer tallies for spike reporting */
  layerBreakdown: Record<string, Partial<Record<SelectorLayer, number>>>;
  fixturePath?: string;
  expectResults: boolean;
}
