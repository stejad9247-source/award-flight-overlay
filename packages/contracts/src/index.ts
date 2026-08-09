/**
 * Hand-maintained TypeScript contracts synchronized with packages/contracts/openapi.json.
 * Automated OpenAPI→TS generation is deferred (see LOOP_STATE.md).
 */

export type VerificationStatus = 'CONFIRMED' | 'CACHED' | 'ESTIMATED' | 'STALE' | 'NOT_FOUND';

export type MatchVerdict = 'MATCHED' | 'POSSIBLE_MATCH' | 'NO_MATCH';

export type TripType = 'one_way' | 'round_trip';

export type SearchStatus = 'COMPLETED' | 'NO_RESULTS' | 'FAILED';

export type Cabin = 'economy' | 'premium_economy' | 'business' | 'first';

export interface DepartureTimeWindow {
  earliest_local?: string | null;
  latest_local?: string | null;
}

export interface CreateSearchRequest {
  origin: string;
  destination: string;
  departure_date: string;
  return_date?: string | null;
  trip_type: TripType;
  passenger_count?: number;
  cabin?: string;
  min_award_seats?: number;
  departure_time_window?: DepartureTimeWindow | null;
  transferable_currencies?: string[];
  preferred_programs?: string[];
}

export interface NormalizedSearchRequest {
  origin: string;
  destination: string;
  departure_date: string;
  return_date?: string | null;
  trip_type: TripType;
  passenger_count: number;
  cabin: Cabin;
  min_award_seats: number;
  departure_time_window?: DepartureTimeWindow | null;
  transferable_currencies: string[];
  preferred_programs: string[];
}

export interface MatchResult {
  verdict: MatchVerdict;
  confidence: number;
  explanation: string;
  signals: string[];
}

export interface DataProvenance {
  provider_id: string;
  provider_display_name: string;
  observed_at: string;
  ingest_method: 'mock' | 'manual_import' | 'api' | 'stub';
  raw_ref?: string | null;
}

export interface Segment {
  origin: string;
  destination: string;
  dep_local: string;
  arr_local: string;
  dep_utc?: string | null;
  arr_utc?: string | null;
  marketing_carrier?: string | null;
  operating_carrier?: string | null;
  flight_number?: string | null;
}

export interface NormalizedItinerary {
  segments: Segment[];
  cabin: Cabin;
  stops: number;
  duration_minutes?: number | null;
  passenger_count: number;
  host_id?: string;
}

export interface MatchCompareRequest {
  host_itinerary: NormalizedItinerary;
  offers: AwardOffer[];
  cabin_flexible?: boolean;
}

export interface OfferMatchComparison {
  offer_id: string;
  match: MatchResult;
}

export interface MatchCompareResponse {
  results: OfferMatchComparison[];
  notes: string[];
}

export interface AwardOffer {
  offer_id: string;
  provider_id: string;
  provider_display_name: string;
  program: string;
  points: number;
  taxes_fees: number;
  tax_currency: string;
  cabin: Cabin;
  segments: Segment[];
  seats?: number | null;
  booking_link?: string | null;
  observed_at: string;
  freshness_ttl_seconds: number;
  verification_status: VerificationStatus;
  confidence: number;
  transfer_compatibility?: Record<string, unknown> | null;
  source_metadata: Record<string, unknown>;
  provenance: DataProvenance;
  match: MatchResult;
}

export interface SearchResponse {
  search_id: string;
  status: SearchStatus;
  created_at: string;
  completed_at?: string | null;
  request: NormalizedSearchRequest;
  provider_ids: string[];
  result_count: number;
  error_code?: string | null;
  error_message?: string | null;
  notes: string[];
}

export interface SearchResultsResponse {
  search_id: string;
  status: SearchStatus;
  offers: AwardOffer[];
  cash_offers: unknown[];
  notes: string[];
}

export interface ErrorBody {
  code: string;
  message: string;
  details: Record<string, unknown>;
}

export interface ErrorResponse {
  error: ErrorBody;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  env: string;
  paper_only_mode: 'local_first';
  bind_host: string;
  auth_required: boolean;
  providers: Record<string, boolean>;
}

export interface ProviderCapabilities {
  provider_id: string;
  display_name: string;
  supported_search_fields: string[];
  freshness_ttl_seconds: number;
  verification_quality: 'confirmed' | 'estimated' | 'cached' | 'manual';
  deep_link_support: boolean;
  rate_limit_per_minute: number | null;
  requires_user_consent: boolean;
  live_enabled: boolean;
}
