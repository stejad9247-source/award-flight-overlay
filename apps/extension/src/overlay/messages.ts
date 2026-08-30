/** Shared message types between content script, background, and side panel. */

import type { AwardOffer, MatchResult, NormalizedItinerary } from '@afo/contracts';

export type CardParsePhase = 'UNPARSED' | 'COLLAPSED_PARSED' | 'EXPANDED_PARSED';

export interface OverlayCardSnapshot {
  cardId: string;
  phase: CardParsePhase;
  hostItinerary: NormalizedItinerary;
  cashPrice: number | null;
  cashCurrency: string | null;
  /** True when the host search is round-trip; cash is not comparable to one-way awards. */
  roundTrip?: boolean;
  airlineLabel: string | null;
  flightNumber: string | null;
  aircraft: string | null;
  expanded: boolean;
}

export interface OverlayMatchBundle {
  cardId: string;
  phase: CardParsePhase;
  hostItinerary: NormalizedItinerary;
  cashPrice: number | null;
  cashCurrency: string | null;
  /** True when the host search is round-trip; cash is not comparable to one-way awards. */
  roundTrip?: boolean;
  offers: AwardOffer[];
  comparisons: Array<{ offer_id: string; match: MatchResult }>;
  best: { offer: AwardOffer; match: MatchResult } | null;
  displayVerdict: 'MATCHED' | 'POSSIBLE_MATCH' | null;
  apiOffline: boolean;
  notes: string[];
}

export type ExtensionMessage =
  | { type: 'ping' }
  | { type: 'afo.api.health' }
  | {
      type: 'afo.api.searchAndMatch';
      cardId: string;
      hostItinerary: NormalizedItinerary;
      phase: CardParsePhase;
      origin: string;
      destination: string;
      departureDate: string;
      cabin?: string;
    }
  | {
      type: 'afo.api.flexibleDates';
      origin: string;
      destination: string;
      startDate: string;
      endDate: string;
      cabin?: string;
    }
  | { type: 'afo.api.watch.create'; watch: WatchCreatePayload }
  | { type: 'afo.api.watch.list' }
  | { type: 'afo.api.watch.check'; watchId?: string }
  | { type: 'afo.api.watch.delete'; watchId: string }
  | { type: 'afo.api.log'; event: string; details?: Record<string, unknown> }
  | { type: 'afo.sidepanel.open'; bundle: OverlayMatchBundle }
  | { type: 'afo.sidepanel.getSelection' }
  | { type: 'afo.apiOffline'; offline: boolean };

export interface FlexibleDateCell {
  departure_date: string;
  cheapest_points: number | null;
  taxes_fees: number | null;
  program: string | null;
  provider_id: string | null;
  seats: number | null;
  offer_count: number;
}

export interface FlexibleDateResult {
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  days: FlexibleDateCell[];
  best_date: string | null;
  best_points: number | null;
  notes: string[];
}

export interface WatchCreatePayload {
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  cabin?: string;
  passenger_count?: number;
  min_award_seats?: number;
  max_points?: number | null;
  programs?: string[];
  label?: string | null;
  real_data_only?: boolean;
}

export interface Watch {
  watch_id: string;
  created_at: string;
  origin: string;
  destination: string;
  start_date: string;
  end_date: string;
  cabin: string;
  passenger_count: number;
  min_award_seats: number;
  max_points: number | null;
  programs: string[];
  label: string | null;
  real_data_only: boolean;
  last_checked_at: string | null;
  last_triggered_at: string | null;
}

export interface WatchHit {
  departure_date: string;
  points: number;
  taxes_fees: number;
  program: string;
  provider_id: string;
  seats: number | null;
  synthetic: boolean;
}

export interface WatchEvaluation {
  watch_id: string;
  label: string | null;
  triggered: boolean;
  checked_at: string;
  hits: WatchHit[];
  best_points: number | null;
  reason: string;
}

export interface WatchEvaluationList {
  evaluations: WatchEvaluation[];
  triggered_count: number;
  notes: string[];
}

export type ExtensionResponse =
  | { ok: true; phase?: number; shell?: boolean }
  | { ok: true; flexibleDates: FlexibleDateResult }
  | { ok: true; watch: Watch }
  | { ok: true; watches: Watch[] }
  | { ok: true; evaluation: WatchEvaluation }
  | { ok: true; evaluations: WatchEvaluationList }
  | { ok: true; deleted: true }
  | { ok: true; healthy: boolean }
  | { ok: true; bundle: OverlayMatchBundle }
  | { ok: true; logged: boolean }
  | { ok: true; opened: boolean }
  | { ok: true; selection: OverlayMatchBundle | null }
  | { ok: false; error: string; apiOffline?: boolean };
