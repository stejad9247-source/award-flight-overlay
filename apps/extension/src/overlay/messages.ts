/** Shared message types between content script, background, and side panel. */

import type { AwardOffer, MatchResult, NormalizedItinerary } from '@afo/contracts';

export type CardParsePhase = 'UNPARSED' | 'COLLAPSED_PARSED' | 'EXPANDED_PARSED';

export interface OverlayCardSnapshot {
  cardId: string;
  phase: CardParsePhase;
  hostItinerary: NormalizedItinerary;
  cashPrice: number | null;
  cashCurrency: string | null;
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
  | { type: 'afo.api.log'; event: string; details?: Record<string, unknown> }
  | { type: 'afo.sidepanel.open'; bundle: OverlayMatchBundle }
  | { type: 'afo.sidepanel.getSelection' }
  | { type: 'afo.apiOffline'; offline: boolean };

export type ExtensionResponse =
  | { ok: true; phase?: number; shell?: boolean }
  | { ok: true; healthy: boolean }
  | { ok: true; bundle: OverlayMatchBundle }
  | { ok: true; logged: boolean }
  | { ok: true; opened: boolean }
  | { ok: true; selection: OverlayMatchBundle | null }
  | { ok: false; error: string; apiOffline?: boolean };
